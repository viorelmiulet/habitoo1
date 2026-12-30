"""Reface textele pentru llms-full (`src/lib/marketing/content/*.md`) din paginile publice, așa cum le trimite serverul.

Rulare, cu serverul de lucru pornit:  python3 scripts/llms-content/extract.py [--check]

Din fiecare pagină se ia numai conținutul din `<main>`: titluri, paragrafe, liste, tabele și întrebări. Rămân pe
dinafară coperțile și exemplele desenate (`role="img"`, `figure`, tot ce poartă eticheta „Exemplu”), iconițele,
butoanele fără adresă și drumul paginii. Cifrele care se schimbă (numărul de portaluri, statisticile publice și
răspunsul despre portaluri de pe prima pagină) devin iar `{{...}}`, ca llms-full să le completeze la citire.
`--check` nu scrie nimic și iese cu 1 dacă un fișier ar ieși altfel decât cel din proiect.
"""
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag

BASE = "http://localhost:8080"
OUT = Path(__file__).resolve().parents[2] / "src/lib/marketing/content"
# `intrebari-frecvente` se scrie în llms-full direct din grupele de întrebări, deci fișierul ei ține doar începutul paginii.
PAGES = {
    "home": "/", "functionalitati": "/functionalitati", "integrari": "/integrari", "preturi": "/preturi", "despre": "/despre",
    "contact": "/contact", "intrebari-frecvente": "/intrebari-frecvente", "anunturi-proprietari": "/anunturi-proprietari",
    "analiza-comparativa-de-piata": "/analiza-comparativa-de-piata", "colaborare-intre-agentii": "/colaborare-intre-agentii",
    "comisioane-agenti-imobiliari": "/comisioane-agenti-imobiliari", "import-proprietati": "/import-proprietati",
    "extensie-chrome": "/extensie-chrome", "aplicatie-mobila": "/aplicatie-mobila",
}
SKIP_TAGS = {"script", "style", "svg", "figure", "button", "input", "textarea", "select", "form", "template", "noscript", "iframe", "video", "label"}
BLOCK = {"p", "div", "section", "ul", "ol", "li", "table", "details", "h1", "h2", "h3", "h4", "h5", "dl", "header", "footer", "article", "aside", "nav", "blockquote"}
HOME_PORTALS_QUESTION = "Pe ce portaluri imobiliare pot publica anunțurile din Habitoo?"
OWNER_STATS = re.compile(r"La \d{1,2} \w+ \d{4}: [\d.]+ (?:de )?anunțuri? de la proprietari din .*?\)\.")
MARKET_STATS = re.compile(r"La \d{1,2} \w+ \d{4}: [\d.]+ (?:de )?ofert[ăe] de piață activ[ăe]\.")


def skipped(node: Tag) -> bool:
    if node.name in SKIP_TAGS:
        return True
    classes = node.get("class") or []
    if node.get("role") == "img" or node.get("aria-hidden") == "true" or "sr-only" in classes:
        return True
    if node.name == "nav" and node.get("aria-label") == "Navigare":
        return True
    # Exemplele desenate: demonstrațiile și cardurile marcate „Exemplu”.
    return node.has_attr("data-example") or node.has_attr("data-demo")


def inline(node) -> str:
    if isinstance(node, NavigableString):
        return str(node)
    if node.name == "svg" and node.get("aria-label"):
        return node["aria-label"]  # bifele din tabele („Da” / „Nu”)
    if isinstance(node, Tag) and node.has_attr("data-store-soon"):
        # Insigna inactivă a unui magazin se citește cu textul ei alternativ („App Store, în curând”), fără link.
        image = node.find("img")
        return image["alt"] if image and image.get("alt") else ""
    if skipped(node) or node.name == "img":
        return ""
    parts: list[str] = []
    before_tag = False
    for child in node.children:
        is_tag = isinstance(child, Tag)
        # Două elemente lipite (două butoane, o etichetă și textul ei) se citesc ca două cuvinte, nu ca unul.
        if is_tag and (before_tag or child.name == "small"):
            parts.append(" ")
        parts.append(inline(child))
        before_tag = is_tag
    text = "".join(parts)
    if node.name == "a" and node.get("href") and not text.strip():
        # Un link care ține doar o imagine (insigna unui magazin) se citește cu textul ei alternativ.
        images = node.find_all("img")
        if len(images) == 1 and images[0].get("alt"):
            text = images[0]["alt"]
    if node.name == "a" and node.get("href") and text.strip():
        return f"[{clean(text)}]({node['href']})"
    if node.name == "br":
        return " "
    return text


def clean(text: str) -> str:
    return re.sub(r"\s+([.,;:!?])", r"\1", re.sub(r"\s+", " ", text.replace("\u00a0", " "))).strip()


def has_block(node: Tag) -> bool:
    return any(isinstance(child, Tag) and not skipped(child) and (child.name in BLOCK or has_block(child)) for child in node.children)


def blocks(node: Tag, out: list[str]) -> None:
    if skipped(node):
        return
    name = node.name
    if name in ("h1", "h2", "h3", "h4", "h5"):
        text = clean(inline(node))
        if text:
            out.append("#" * int(name[1]) + " " + text)
        return
    if name == "details":
        summary = node.find("summary")
        if summary:
            out.append("### " + clean(inline(summary)))
        for child in node.children:
            if isinstance(child, Tag) and child.name != "summary":
                blocks(child, out)
        return
    if name == "table":
        rows = [[clean(inline(cell)) or "–" for cell in row.find_all(["th", "td"])] for row in node.find_all("tr")]
        rows = [row for row in rows if row]
        if rows:
            lines = ["| " + " | ".join(rows[0]) + " |", "| " + " | ".join("---" for _ in rows[0]) + " |"]
            lines += ["| " + " | ".join(row) + " |" for row in rows[1:]]
            out.append("\n".join(lines))
        return
    if name in ("ul", "ol"):
        items = [child for child in node.children if isinstance(child, Tag) and child.name == "li" and not skipped(child)]
        if any(has_block(item) for item in items):
            for item in items:
                blocks(item, out)
            return
        lines = [clean(inline(item)) for item in items]
        lines = [line for line in lines if line]
        if lines:
            out.append("\n".join((f"{index + 1}. " if name == "ol" else "* ") + line for index, line in enumerate(lines)))
        return
    if name == "img":
        return
    if has_block(node):
        run: list[str] = []

        def flush() -> None:
            text = clean("".join(run))
            run.clear()
            if text:
                out.append(text)

        for child in node.children:
            if isinstance(child, Tag) and not skipped(child) and (child.name in BLOCK or child.name in ("table", "details") or has_block(child)):
                flush()
                blocks(child, out)
            else:
                run.append(inline(child) + (" " if isinstance(child, Tag) else ""))
        flush()
        return
    text = clean(inline(node))
    if text:
        out.append(text)


PORTAL_LINK = re.compile(r"\[([^\]]+)\]\(/integrari/([^)#?]+)\)")


def without_database_portals(out: list[str], slugs: set[str]) -> list[str]:
    """Scoate portalurile adăugate din SuperAdmin: rândurile lor din liste și tabele și cardul cu numele lor."""
    gone: set[str] = set()
    kept: list[str] = []
    for block in out:
        lines = []
        for line in block.split("\n"):
            link = PORTAL_LINK.search(line)
            if link and link.group(2) not in slugs and (line.startswith("* ") or line.startswith("| ")):
                gone.add(link.group(1))
                continue
            lines.append(line)
        if lines:
            kept.append("\n".join(lines))
    result: list[str] = []
    dropping = False
    for block in kept:
        if block.startswith("#"):
            dropping = block.lstrip("# ").strip() in gone
        if not dropping:
            result.append(block)
    return result


def page_markdown(slug: str, html: str, portals: str, slugs: set[str]) -> str:
    soup = BeautifulSoup(html, "html.parser")
    main = soup.find("main")
    out: list[str] = []
    blocks(main, out)
    out = without_database_portals(out, slugs)
    if slug == "home":
        # Lista de nume de pe prima pagină: rămân numai portalurile cu pagină în cod.
        out = ["\n".join(line for line in block.split("\n") if "](/integrari/" in line) if block.startswith("* [") and "](/integrari/" in block else block for block in out]
        # Caruselul are două benzi, deci două liste una după alta: în text rămân o singură listă.
        merged: list[str] = []
        for block in out:
            if merged and block.startswith("* [") and "](/integrari/" in block and merged[-1].startswith("* [") and "](/integrari/" in merged[-1]:
                merged[-1] += "\n" + block
            else:
                merged.append(block)
        out = merged
    text = "\n\n".join(out)
    text = text.replace(portals, "{{PORTALS_LABEL}}")
    if slug == "anunturi-proprietari":
        text = OWNER_STATS.sub("{{PUBLIC_STATISTICS}}", text)
    if slug == "analiza-comparativa-de-piata":
        text = MARKET_STATS.sub("{{PUBLIC_STATISTICS}}", text)
    if slug == "home":
        text = re.sub(r"(### " + re.escape(HOME_PORTALS_QUESTION) + r"\n\n)[^\n]+", r"\1{{HOME_PORTALS_ANSWER}}", text)
    if slug == "intrebari-frecvente":
        text = text.split("\n\n## ")[0]
    return text + "\n"


def fetch(path: str) -> str:
    return urllib.request.urlopen(BASE + path, timeout=120).read().decode("utf-8")


def main() -> int:
    check = "--check" in sys.argv
    count = re.search(r"<h1[^>]*>.*?(\d+)(?:<[^>]+>|\s|&nbsp;)*(de portaluri|portaluri)", fetch("/integrari"), re.S)
    if not count:
        print("Nu am găsit numărul de portaluri în titlul paginii /integrari.")
        return 1
    portals = f"{count.group(1)} {count.group(2)}"
    root = Path(__file__).resolve().parents[2]
    slugs = set(json.loads(subprocess.run(["bun", "scripts/llms-content/static-portals.ts"], cwd=root, capture_output=True, text=True, check=True).stdout))
    changed = 0
    for slug, path in PAGES.items():
        text = page_markdown(slug, fetch(path), portals, slugs)
        target = OUT / f"{slug}.md"
        if target.read_text() != text:
            changed += 1
            print(("diferit: " if check else "scris: ") + target.name)
            if not check:
                target.write_text(text)
    print(f"{len(PAGES)} pagini, {changed} {'diferite' if check else 'rescrise'}")
    return 1 if check and changed else 0


if __name__ == "__main__":
    sys.exit(main())
