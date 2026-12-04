#import "../reader/book.typ": card-source, chunk
#show: card-source

= 语法树与模式匹配：例子 <ast-match>

== 语法树的表达 <ast-match:1>

在 @sexp[] 中，我们用 `Atom` 和 `List` 表示其结构，并写成了 @ocaml 类型 @sexp-type。在那里，我们是以 Zettelkasten 为例子进行的。现在用同样的类型表示一门小语言。这门语言有整数、加法和乘法，加法和乘法都恰好有两个操作数。我们挑 `(+ 1 (* 2 3))` 来看，意思是 $1 + 2 times 3$。

#chunk(id: <arithmetic-form>)[
  ```ocaml
  let form =
    List [
      Atom "+";
      Atom "1";
      List [Atom "*"; Atom "2"; Atom "3"];
    ]
  ```
]

这棵树保留了原子和括号嵌套的结构。

要知道 `"+"` 表示加法、`"1"` 表示整数，我们还要按小语言的语法来读它。我们也可以把这些语法规则直接写进另一种树的类型里。这事实上是一种领域特定逻辑，即，细化@sexp[]之中的原子对象，使之能利用 OCaml 的强类型来约束系统结构。

#chunk(id: <arithmetic-expr>)[
  ```ocaml
  type expr =
    | Int of int
    | Add of expr * expr
    | Mul of expr * expr
  ```
]

同一个表达式在这个类型里写成 `Add (Int 1, Mul (Int 2, Int 3))`。加法和乘法各有一个构造器。`Add of expr * expr` 也规定了左右两个操作数都必须是 `expr`。

== 从模式里取出子树 <ast-match:2>

怎么识别出某个具有特定@ast-pattern-match[模式]树的对应变量？先看加法分支的模式。根据 @sexp[]的基本设计，列表第一项必须是 `Atom "+"`，第二、三项分别绑定给 `left` 和 `right`，它应该形如 ```lisp (+ @left @right)``` (这事实上是 Lisp 模式匹配的标准写法)，目标是匹配出 `@right` 和 `@left`。在 OCaml 之中，可以被写成

#chunk(id: <add-mode>)[
  ```ocaml
  | List [Atom "+"; left; right] -> Some (left, right)
  ```
]

这样，我们就可以将模式匹配函数写成

#chunk(id: <add-operands>)[
  ```ocaml
  let add_operands input =
    match input with
    <<add-mode>>
    | _ -> None
  ```
]

做模式匹配时，把 @arithmetic-form[`form`] 传给函数。左边是单个原子，右边是整棵乘法子树，两边的类型都是 `sexp`。这事实上就是树结构的模式匹配。

#chunk(id: <matched-addition>)[
  ```ocaml
  let operands = add_operands form
  (* Some (Atom "1", List [Atom "*"; Atom "2"; Atom "3"]) *)
  ```
]

再试一下 `(+ 1)`。这个列表只有两个元素，所以第一条分支匹配失败。OCaml 接着试 `_`，它匹配任意剩下的值，于是这次返回 `None`。

#chunk(id: <unmatched-addition>)[
  ```ocaml
  let incomplete = List [Atom "+"; Atom "1"]
  let incomplete_operands = add_operands incomplete
  (* None *)
  ```
]

这里的 `None` 表示这个值的最外层不符合加法模式。`Some (left, right)` 也只说明最外层符合这个模式，子树内部是什么，由 `left` 和 `right` 各自保留。对比小语言的 `expr`，`Add of expr * expr` 已经把两个操作数写进类型里，因此 `Add (Int 1)` 会触发 OCaml 的类型检查错误。

== 运行这两个匹配

下面用 @sexp-type 引入 @sexp[] 中定义的类型，再拼上前文的代码块。两个断言分别检查匹配成功时取出的子树和匹配失败时返回的 `None`。

#chunk(id: <ast-match-main>, target: "ast-match/main.ml")[
  ```ocaml
  <<sexp-type>>
  <<arithmetic-form>>
  <<add-operands>>
  <<matched-addition>>
  <<unmatched-addition>>

  let () =
    assert (operands = Some (Atom "1", List [Atom "*"; Atom "2"; Atom "3"]));
    assert (incomplete_operands = None)
  ```
]

#chunk(id: <ast-match-dune>, target: "ast-match/dune")[
  ```text
  (executable (name main))
  ```
]

在项目根目录提取并运行示例。两个断言都通过时，程序会直接退出。

```sh
./build tangle
opam exec -- dune exec --root out ./ast-match/main.exe
```
