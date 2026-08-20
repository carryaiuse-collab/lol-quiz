# -*- coding: utf-8 -*-
"""
把整個站台切換到自訂網域，一次改完所有寫死的網址並重產 QR。

用法：
    python tools/switch-domain.py quiz.carry.live

執行前必須先在網域的 DNS 加一筆 CNAME：
    類型 CNAME / 主機名稱 quiz / 指向 carryaiuse-collab.github.io

本腳本會先確認 DNS 真的指到 GitHub Pages 才動手 —— 因為只要 repo 裡出現
CNAME 檔案，GitHub 就會立刻把站台切到該網域，DNS 還沒好的話線上會直接掛掉。

改完後還要做兩件事（腳本不會代勞）：
    1. git commit + push
    2. GitHub repo → Settings → Pages → 勾選 Enforce HTTPS
       （憑證簽發需要幾分鐘，等 Pages 頁面不再顯示警告再勾）
"""
import io
import os
import re
import subprocess
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OLD_HOST = "carryaiuse-collab.github.io"
OLD_BASE = "https://carryaiuse-collab.github.io/lol-quiz/"
PAGES_TARGET = "carryaiuse-collab.github.io"


def die(msg):
    print("中止：" + msg)
    sys.exit(1)


def check_dns(domain):
    """CNAME 必須指到 <user>.github.io，否則貼上 CNAME 檔會讓站台無法連線。"""
    try:
        out = subprocess.run(
            ["nslookup", "-type=CNAME", domain],
            capture_output=True, text=True, timeout=30,
        ).stdout
    except Exception as e:
        die("無法查詢 DNS：%s" % e)

    if PAGES_TARGET in out:
        print("DNS OK：%s -> %s" % (domain, PAGES_TARGET))
        return

    print(out.strip() or "(無回應)")
    die(
        "%s 尚未指向 %s。\n"
        "        請先到網域的 DNS 設定加一筆 CNAME，等生效後再執行本腳本。" % (domain, PAGES_TARGET)
    )


def rewrite(path, new_base, new_host):
    p = os.path.join(REPO, path)
    s = io.open(p, encoding="utf-8").read()
    before = s
    s = s.replace(OLD_BASE, new_base)
    s = s.replace(OLD_HOST + "/lol-quiz", new_host)   # board.html 顯示的短字串
    s = s.replace(OLD_HOST, new_host)
    if s != before:
        io.open(p, "w", encoding="utf-8", newline="").write(s)
        print("  改寫：%s" % path)
    else:
        print("  無變更：%s" % path)


def make_qr(url):
    try:
        import segno
    except ImportError:
        die("需要 segno 才能重產 QR：pip install segno")
    qr = segno.make(url, error="q")
    qr.save(os.path.join(REPO, "qr.svg"), kind="svg", scale=10, border=4,
            dark="#17120f", light="#ffffff")
    qr.save(os.path.join(REPO, "qr.png"), kind="png", scale=24, border=4,
            dark="#17120f", light="#ffffff")
    print("  重產 QR：qr.svg / qr.png")

    # 產生器不會出錯不代表內容對，實際解碼確認一次
    try:
        import cv2
        data, _, _ = cv2.QRCodeDetector().detectAndDecode(
            cv2.imread(os.path.join(REPO, "qr.png")))
        if data != url:
            die("QR 解碼結果與預期不符：%r != %r" % (data, url))
        print("  QR 解碼驗證通過：%s" % data)
    except ImportError:
        print("  （沒有 cv2，略過 QR 解碼驗證）")


def main():
    if len(sys.argv) != 2:
        die("用法：python tools/switch-domain.py <網域>   例如 quiz.carry.live")

    domain = sys.argv[1].strip().lower().rstrip(".")
    if not re.match(r"^[a-z0-9-]+(\.[a-z0-9-]+)+$", domain):
        die("網域格式看起來不對：%s" % domain)

    check_dns(domain)

    new_base = "https://%s/" % domain
    print("切換到 %s" % new_base)

    for f in ("index.html", "board.html", "README.md"):
        rewrite(f, new_base, domain)

    io.open(os.path.join(REPO, "CNAME"), "w", encoding="utf-8", newline="\n").write(domain + "\n")
    print("  寫入：CNAME")

    make_qr(new_base)

    left = 0
    for f in ("index.html", "board.html", "README.md"):
        left += io.open(os.path.join(REPO, f), encoding="utf-8").read().count(OLD_HOST)
    print("\n殘留的舊網址參照：%d 處" % left)
    print("接著：git add -A && git commit && git push，")
    print("      然後到 Settings -> Pages 勾選 Enforce HTTPS。")


if __name__ == "__main__":
    main()
