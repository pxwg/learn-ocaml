# OCaml 学习笔记

在 `notes/` 里写 Typst 卡片。`index.typ` 是导览页，网页会自动列出卡片。每张卡片用形如 `= 标题 <card-id>` 的标题声明 ID，可用 `@card-id` 引用。`#chunk` 声明代码块，`target` 指定输出路径，`<<id>>` 展开其他代码块。见 [第一个 OCaml 示例](notes/first-example.typ)。

需要 OCaml 5.5.1、opam 和支持 HTML 导出的 Typst CLI。

```sh
opam install 'dune>=3.24.2' yojson
./build weave                # 生成可直接用浏览器打开的 index.html
./build tangle               # 将代码和示例的 Dune 配置提取到 out/
opam exec -- dune exec --root out ./first-example/main.exe
```

工具链来自 Ospero 的 `lit/`（`485371a`），所需的 Ospero 源码随项目放在 `vendor/ospero/`。
