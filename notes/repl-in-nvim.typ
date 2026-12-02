#import "../reader/book.typ": card-source, chunk
#show: card-source

= 在 Neovim 中 REPL 地写作 OCaml <repl-in-nvim>

== 以输出目标为单位

笔记是源码，输出目标决定 REPL 的初始环境。

在整个文学编程流程中，Ospero 负责展开 `<<…>>`。Neovim 用原生终端打开 utop 会话，没有 utop 时退回 `ocaml`。OCaml 的 `#use` 按顺序执行文件里的顶层代码，保留定义，也会运行文件末尾的两个断言 (这里以@ast-match[]这个笔记的函数 @add-operands 为例)。

执行 `:Lit tangle` 之后，在任意 OCaml 提示符里手动输入下面几行，效果相同。

```ocaml
#use "out/ast-match/main.ml";;
add_operands form;;
add_operands (List [Atom "+"; Atom "1"]);;
```

第一条调用打印 `Some (Atom "1", List [Atom "*"; Atom "2"; Atom "3"])`，第二条打印 `None`，两条都显示结果的类型 `(sexp * sexp) option`。笔记组装出 `main.ml`，REPL 从那里接着往下写。我们可以在提示符里临时定义输入，改一个参数，再看一次结果。

== Neovim 里的操作

所有命令都写成 `:Lit 子命令`：`new`、`find`、`tangle`、`repl` 和 `eval`。其中 `repl` 和 `eval` 都以输出目标为单位。光标所在的代码块只通往一个输出目标时，直接选中它，有多个目标时由我们选择。光标不在代码块里时，从所有 `.ml` 目标中选。

两者读的是 OCaml LSP 投影里的展开文本，未保存的修改也算在内。命令把这份文本写进临时文件，再交给 `#use`，不经过 `out/`。

=== `:Lit repl`

在代码块里执行 `:Lit repl`（`<leader>zr`），右侧会打开一个 utop 终端，窗口名形如 `lit-repl://ast-match/main.ml`。等提示符出现后，命令自动输入 `#use`，载入当前示例。之后就在 utop 里继续写，补全、历史和高亮都由 utop 提供。

再执行一次 `:Lit repl` 就是显式重载。同一个窗口里的旧会话结束，新会话从当前的展开代码重新建立。这样，重新定义 `sexp` 后，函数和示例值会一起从同一份代码重新建立。上一轮在提示符里临时定义的值也随旧会话结束。

=== `:Lit eval`

`:Lit eval`（`<leader>ze`）只求值一次。普通模式下取当前行，可视模式下取选区，也可以写成 `:5Lit eval` 指定行。末尾的 `;;` 可写可不写。比如在 @ast-match[] 里选中 `add_operands incomplete`，会弹出一个无边框的浮窗：

```ocaml
- : (sexp * sexp) option = None
```

每次求值都启动一个新的 `ocaml` 进程，先载入当前示例，再求值选中的代码，因此结果只取决于此刻的笔记和这段代码，与 REPL 里的临时定义无关。光标一动，浮窗就关闭。示例本身载入失败时，不弹浮窗，只用一条通知报告第一个错误。

=== 尚未处理的地方

- 载入失败时，报错位置是展开后 `main.ml` 的行号，还没有映射回笔记。
- `#use` 不会加载 dune 文件里 `(libraries ...)` 声明的库，依赖外部库的示例暂时无法在这两个命令里运行。
