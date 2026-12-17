import hashlib
import html
import re
import unicodedata
from urllib.parse import parse_qsl, urlencode, urlsplit


def clean(value):
    return " ".join(html.unescape(re.sub("<[^>]+>", "", value or "")).split())


def fingerprint(title, summary):
    fields = [re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", s).casefold())
              for s in (title, summary)]
    if not all(fields):
        return None
    return hashlib.sha256("\0".join(fields).encode()).hexdigest()


def normalize(link):
    try:
        u = urlsplit(link.strip())
    except ValueError:
        return link
    params = [(k, v) for k, v in parse_qsl(u.query, keep_blank_values=True)
              if not k.lower().startswith("utm_") and k.lower() not in {"fbclid", "gclid"}]
    host = u.netloc.lower()
    if host in {"blog.naver.com", "m.blog.naver.com"}:
        post = re.fullmatch(r"/([\w.-]+)/(\d+)/?", u.path)
        if post:
            return "https://blog.naver.com" + u.path.rstrip("/")
        if u.path.lower() == "/postview.naver":
            args = dict(params)
            blog, number = args.get("blogId", ""), args.get("logNo", "")
            if re.fullmatch(r"[\w.-]+", blog) and number.isdigit():
                return f"https://blog.naver.com/{blog}/{number}"
    return u._replace(netloc=host, fragment="", query=urlencode(sorted(params, key=lambda pair: pair[0]))).geturl()
