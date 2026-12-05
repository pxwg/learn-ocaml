"""Check the learning workspace, HTML reader, and editor integration."""
from pathlib import Path
from html.parser import HTMLParser
import shutil
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parent
LIT = ["opam", "exec", "--", "dune", "exec", "--no-print-directory", "./lit.exe", "--"]


def run(*args):
    subprocess.run(args, cwd=ROOT, check=True)


def compare(label, actual, expected):
    if actual.keys() != expected.keys():
        raise ValueError(f"{label}: missing {expected.keys() - actual.keys()}, "
                         f"unexpected {actual.keys() - expected.keys()}")
    changed = [path for path in sorted(expected) if actual[path] != expected[path]]
    if changed:
        raise ValueError(f"{label}: different files: {', '.join(changed)}")
    print(f"{label}: {len(expected)} files identical", flush=True)


def tree(directory):
    return {p.relative_to(directory).as_posix(): p.read_bytes()
            for p in directory.rglob("*") if p.is_file()}


class Reader(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.cards = {"home"}
        self.blocks = {}
        self.targets = {}
        self.links = set()
        self.embeds = set()
        self.block_owners = {}
        self.card = "home"
        self.block = None
        self.code = False
        self.splice = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "template":
            self.card = attrs["data-id"]
            if self.card in self.cards:
                raise ValueError(f"duplicate card: {self.card}")
            self.cards.add(self.card)
        if tag == "details" and "data-block" in attrs:
            self.block = attrs["data-block"]
            if self.block in self.blocks:
                raise ValueError(f"duplicate block: {self.block}")
            self.block_owners[self.block] = self.card
            self.blocks[self.block] = []
            if "data-target" in attrs:
                self.targets[self.block] = attrs["data-target"]
        if self.block is not None and tag == "code":
            self.code = True
        if tag == "a" and "data-card" in attrs:
            target = attrs.get("data-block")
            self.links.add((attrs["data-card"], target))
            if self.code and target is not None:
                self.blocks[self.block].append((True, (target, attrs["data-padding"])))
                self.splice = True
        if "data-embed" in attrs:
            self.embeds.add((attrs["data-embed"], None))
        if "data-embed-block" in attrs:
            self.embeds.add((attrs["data-embed-card"], attrs["data-embed-block"]))
        if "data-lit-chunk" in attrs:
            raise ValueError("chunk placeholder survived weave")

    def handle_endtag(self, tag):
        if tag == "template":
            self.card = "home"
        if tag == "details":
            self.block = None
        if tag == "code":
            self.code = False
        if tag == "a":
            self.splice = False

    def handle_data(self, data):
        if self.code and not self.splice:
            self.blocks[self.block].append((False, data))

    def check(self, expected):
        for card, block in self.links | self.embeds:
            if card not in self.cards or (block is not None and self.block_owners.get(block) != card):
                raise ValueError(f"dangling reader link: {card}, {block}")

        def expand(key, active):
            if key in active:
                raise ValueError(f"reader splice cycle: {key}")
            output = []
            after_splice = False
            for splice, piece in self.blocks[key]:
                if splice:
                    target, padding = piece
                    body = expand(target, active | {key})
                    output.append("\n".join(padding + line if line.strip() else line
                                            for line in body.split("\n")))
                else:
                    output.append(piece.removeprefix("\n") if after_splice else piece)
                after_splice = splice
            return "".join(output)

        compare("HTML", {path: expand(key, set()).encode() for key, path in self.targets.items()}, expected)


def copy_reader(workspace):
    source = ROOT / "reader"
    target = workspace / "reader"
    shutil.copytree(source, target, ignore=shutil.ignore_patterns("node_modules"))
    packages = source / "node_modules"
    if packages.is_dir():
        (target / "node_modules").symlink_to(packages, target_is_directory=True)


def check_indentation(workspace):
    notes = workspace / "notes"
    notes.mkdir(parents=True)
    copy_reader(workspace)
    (workspace / "index.typ").write_text('''= Guide <home>

#include-note[@leaf]
#include-note[@indentation]
''')
    source = notes / "indentation.typ"
    fixture = '''#import "../reader/book.typ": chunk

= Indentation <indentation>

An inline fraction $x/2$.

$ cases(x & "if" x > 0, 0 & "otherwise") $

#chunk(id: <leaf>)[
  ```ocaml
  let answer =
    42

  let enabled = true
  ```
]

#chunk(id: <wrapper>)[
    ```ocaml
    module Demo = struct
      <<leaf>>
    end
    ```
]

#chunk(id: <output>, target: "example.ml")[
  ```ocaml
  <<wrapper>>
  module Again = struct
      <<leaf>>
  end
  ```
]

#chunk(id: <literal>, target: "literal.txt", noweb: false)[
  ```text
    <<literal-marker>>
  ```
]
'''
    source.write_text(fixture)
    expected = {
        "example.ml": b"module Demo = struct\n  let answer =\n    42\n\n  let enabled = true\nend\n"
                      b"module Again = struct\n    let answer =\n      42\n\n    let enabled = true\nend\n",
        "literal.txt": b"  <<literal-marker>>\n",
    }
    run(*LIT, "tangle", workspace)
    compare("indentation", tree(workspace / "out"), expected)
    run(*LIT, "weave", workspace)
    html = (workspace / "index.html").read_text()
    if (html.count('<mjx-container class="MathJax" jax="CHTML"') != 2
            or html.count("<mjx-assistive-mml") != 2
            or '<style data-zk-math>' not in html
            or 'font-family: MJX-GP-' not in html
            or '__PAGELLA_FONTS__' in html):
        raise ValueError("expected inline and display MathJax with embedded Pagella fonts")
    book = Reader()
    book.feed(html)
    book.close()
    book.check(expected)
    if ("indentation", "leaf") not in book.embeds or ("indentation", "leaf") not in book.links:
        raise ValueError("embedded chunk must point to its original block")
    if ("indentation", None) not in book.embeds:
        raise ValueError("missing prose embed")

    for original, replacement, message in (
        ("  let answer =", " let answer =", "code line starts to the left of its fence"),
        ("\n  ```\n]", "\n ```\n]", "align the closing code fence with its opening fence"),
    ):
        source.write_text(fixture.replace(original, replacement, 1))
        line = fixture[:fixture.index(original)].count("\n") + 1 + original.startswith("\n")
        result = subprocess.run([*LIT, "tangle", workspace], cwd=ROOT, capture_output=True, text=True)
        if result.returncode != 1 or f"{source}:{line}:1: {message}" not in result.stderr:
            raise ValueError(f"expected a located indentation diagnostic, got: {result.stderr}")
        if tree(workspace / "out") != expected:
            raise ValueError("failed tangle modified the output")


def check_ocaml_lsp(workspace):
    if shutil.which("nvim") is None:
        print("OCaml LSP: skipped (Neovim unavailable)")
        return
    opam = ["opam", "exec", "--"]
    if subprocess.run([*opam, "ocamllsp", "--version"], cwd=ROOT,
                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        print("OCaml LSP: skipped (ocamllsp unavailable)")
        return

    def chunk(key, code, target=None, language="ocaml"):
        target_arg = "" if target is None else f', target: "{target}"'
        fence = chr(96) * 3
        body = "".join(f"  {line}\n" for line in code.splitlines())
        return f"#chunk(id: <{key}>{target_arg})[\n  {fence}{language}\n{body}  {fence}\n]\n\n"

    notes = workspace / "notes"
    notes.mkdir(parents=True)
    shared, target = notes / "shared.typ", notes / "target.typ"
    source = '= 共享源码 <shared>\n\n@targets[]\n\n' + chunk("use", "let result = x")
    source += chunk("local", 'let value = String.length "é"\nlet foo = value')
    source += chunk("dune-project", "(lang dune 3.24)", "dune-project", "text")
    source += chunk("dune", "(library (name example) (wrapped false))", "dune", "text")
    source += chunk("provider", "let provided = 42", "provider.ml")
    generated_from = "= Targets <targets>\n\n" + chunk("root", '''module A = struct
  let x = 42
  <<use>>
end
module B = struct
  let x = "s"
  <<use>>
end
<<local>>
let cross = Provider.provided''', "test.ml")
    shared.write_text(source, encoding="utf-8")
    target.write_text(generated_from, encoding="utf-8")
    run("nvim", "--headless", "-u", "NONE", "-i", "NONE", "-l", ROOT / "test/editor.lua", workspace, ROOT)
    print("OCaml LSP: native Neovim, hover, definition, rename, live completion and saved diagnostics passed")


def check_toplevel(workspace):
    if shutil.which("nvim") is None:
        print("OCaml toplevel: skipped (Neovim unavailable)")
        return
    notes = workspace / "notes"
    notes.mkdir(parents=True)
    copy_reader(workspace)
    (workspace / "index.typ").write_text("= Guide <home>\n")
    (notes / "demo.typ").write_text('''= Toplevel <demo>

#chunk(id: <demo-project>, target: "dune-project")[
  ```text
  (lang dune 3.24)
  ```
]

#chunk(id: <pick>)[
  ```ocaml
  let pick = function
    | [x; _] -> Some x
    | _ -> None
  ```
]

#chunk(id: <demo-main>, target: "demo/main.ml")[
  ```ocaml
  <<pick>>
  let sample = [1; 2]
  let first = pick sample
  ```
]
''', encoding="utf-8")
    run("nvim", "--headless", "-u", "NONE", "-i", "NONE", "-l", ROOT / "test/toplevel.lua", workspace, ROOT)
    print("OCaml toplevel: :Lit eval floats and :Lit repl passed")


def check_notes(workspace):
    shutil.copytree(ROOT / "notes", workspace / "notes")
    copy_reader(workspace)
    shutil.copyfile(ROOT / "index.typ", workspace / "index.typ")
    run("typst", "compile", "--root", workspace, workspace / "index.typ", workspace / "standalone.pdf")
    run(*LIT, "tangle", workspace)
    run(*LIT, "weave", workspace)
    book = Reader()
    book.feed((workspace / "index.html").read_text())
    book.close()
    book.check(tree(workspace / "out"))


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temporary:
        work = Path(temporary).resolve()
        check_indentation(work / "indentation")
        check_ocaml_lsp(work / "ocaml-lsp")
        check_toplevel(work / "toplevel")
        check_notes(work / "book")
    run("opam", "exec", "--", "dune", "build", "@runtest", "nvim/lit_lsp.exe")
