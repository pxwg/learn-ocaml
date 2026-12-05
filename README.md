# OCaml 学习笔记

在 `notes/` 里写 Typst 卡片。`index.typ` 是导览页，网页会自动列出卡片。每张卡片用形如 `= 标题 <card-id>` 的标题声明 ID，可用 `@card-id` 引用。`#chunk` 声明代码块，`target` 指定输出路径，`<<id>>` 展开其他代码块。见 [第一个 OCaml 示例](notes/first-example.typ)。

需要 OCaml 5.5.1、opam 和支持 HTML 导出的 Typst CLI。生成网页还需要 Node.js 24 和 npm。Neovim 编辑集成使用 Tinymist 和 OCaml LSP。

```sh
opam install 'dune>=3.24.2' yojson uri lwt ocaml-lsp-server
./edit                       # 打开导览页，也可传入 notes/ 下的文件
npm ci --prefix reader       # 安装构建时使用的 MathJax 和 Pagella 字体
./build weave                # 生成可离线打开的 index.html
./build tangle               # 将代码和示例的 Dune 配置提取到 out/
opam exec -- dune exec --root out ./first-example/main.exe
python3 check.py             # 验证示例、渲染器和编辑器集成
```

首次打开时，在 Neovim 中确认信任项目配置。也可以打开项目的 `.nvim.lua`，在该缓冲区运行 `:trust` 后重开。用 `:Lit new` 或 `<leader>zn` 新建卡片，用 `:Lit find` 或 `zf` 搜索，用 `:Lit tangle` 提取代码。在代码块里用 `:Lit repl` 或 `<leader>zr` 打开载入当前示例的 utop，用 `:Lit eval` 或 `<leader>ze` 求值当前行或选区，结果显示在浮窗里。两者都使用包含未保存修改的展开代码。Tinymist 和 `nvim` 需要在 `PATH` 中。

工具链来自 Ospero 的 `lit/`（`485371a`），所需的 Ospero 源码随项目放在 `vendor/ospero/`。示例卡片中的 Dune 配置同时供 `out/` 和编辑器的 OCaml 投影使用。
