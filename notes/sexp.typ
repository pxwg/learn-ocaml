#import "../reader/book.typ": card-source, chunk
#show: card-source

= S 表达式 <sexp>

== 从 Typst 引用看一棵树

在 Zettelkasten 笔记里，我们常给 Typst 引用加一段显示文字。举例来说：

```typ
@20261104T152746-1[结构化拆分与补全]
```

把这段内容画成一棵树，根是引用，下面有引用目标和补充文字两条分支。用 Lisp 风格的 S 表达式可以这样写。

```lisp
(reference
  (target "20261104T152746-1")
  (supplement
    (text "结构化拆分与补全")))
```

从最内层读起。`(text "结构化拆分与补全")` 是一个有两个元素的列表，里面的 `text` 和带引号的字符串都是原子。这个列表又是 `(supplement ...)` 的第二个元素。最外层列表有三个元素，依次是原子 `reference`、`target` 列表和 `supplement` 列表。

我们把 `reference` 读成节点名，是因为这里约定用列表的第一个元素标记节点，后面的元素表示它携带的数据或子节点。S 表达式本身只给我们原子和列表。

== 把原子和列表写成 OCaml 类型

一个 S 表达式可以是原子，也可以是由 S 表达式组成的列表。这句话可以直接写成递归类型。

#chunk(id: <sexp-type>)[
  ```ocaml
  type sexp =
    | Atom of string
    | List of sexp list
  ```
]

在 `List of sexp list` 里，大写的 `List` 是我们定义的构造器，小写的 `list` 是 OCaml 自带的列表类型。`sexp list` 表示列表里的每一项都是 `sexp`，所以某一项又可以用 `List` 构造。`Atom` 和空列表 `List []` 都可以结束这一层递归。

先写出 `(target "20261104T152746-1")`。这个例子里的 `Atom` 只保存文字，`target` 这样的符号和带引号的文本都用 OCaml 的 `string` 保存。

```ocaml
let target = List [Atom "target"; Atom "20261104T152746-1"]
```

`target` 本身也是一个 `sexp`，所以可以直接放进外层列表。

```ocaml
let reference =
  List [
    Atom "reference";
    target;
    List [
      Atom "supplement";
      List [Atom "text"; Atom "结构化拆分与补全"];
    ];
  ]
```

这本质上就是将 Lisp 中的 `sexp` 解释成了 @ocaml 中的 @adt。
