#import "../reader/book.typ": card-source, chunk, include-note
#show: card-source

= 语法树的模式匹配 <ast-pattern-match>

这是在 Ocaml 中实现被 Lisp 启发的语法树模式匹配的通论，直接的实现例子而非理论和动机可以参考@ast-match[这个卡片]。

== 模式作为数据 <ast-pattern-match:1>

我们知道，一个语法树可以用 @sexp[] 来表示，其类型可以被写成如下形式：
#include-note[@sexp-type]

在@ast-match[]中，我们探讨过这个模型的一个实现，并实现了一个整数的加法和乘法复合运算表达器。在那里，面对需要模式匹配形如 ```lisp (+ @left @right)``` 结果的任务，我们选取的是构建一个模式匹配函数，其模式匹配的领域逻辑可以被写成
#include-note[@add-mode]

然而，可想而知，如果我们为每一个模式匹配任务都定制一个 @ocaml 函数，会存在很多重复劳动，也不适合大语言模型自主编写。一个指导性意见是，找到这套领域逻辑的生成机制，并使用这一生成机制作为原语 (而非使用通用编程语言为原语) 来构建所有的领域逻辑。这事实上也是强类型语言下@dsl-intro[]的构建原则，即所谓 @reification 过程。

接下来我们就尝试为“匹配带有特定模式语法树并提取数据”这一任务构建其数学模型，并以此来组织一套@dsl-intro[]。

我们先从熟悉的 Lisp 语法出发 (因为其 pattern 和 match 的形式几乎一致)，再将其用在 @ocaml 上。在 Lisp 系语法 (比如 Tree-Sitter query 语言) 中，对一个语法树的匹配包含两种对象，一种是通配符 (wildcard) `_`，它对应“任意节点都满足匹配模式”；另一种是捕捉 (capture) `@name`，它将当前位置的整棵 @sexp[]子树绑定给 `name`。

比如，在这个@arithmetic-expr[样例]之中，如果我们写这个形式：
```lisp
(+ _ _)
```
就对应着匹配任意的加法表达式。而在这个@add-mode[样例]中，我们所匹配的本质上是形如
```lisp
(+ @left @right)
```
的表达式，这可以被等价地写成如下形式
```lisp
(+
  (capture left)
  (capture right))
```
这里：
- `@left` 匹配任意一个子树，并将其绑定到 `left`。
- `@right` 匹配任意一个子树，并将其绑定到 `right`。

因此，在使用 @adt 描述 match 规则时，我们本质上是用添加了上述两个对象的 @sexp[]来描述我们需要匹配的 *pattern*。因此，*pattern 本身就是一个 @sexp*——这其实是我们在 Lisp 中早已熟知的事实。

然而，在 @ocaml 中，由于我们需要用 @adt 来表述对应的 @sexp，为了扩展其包含上述两个对象，最小的改动将会是 (可以和 @sexp-type 来比较一下) 在标准的 @sexp-type，即如下类型
#chunk(id: <pattern-type-sexp>)[
  ```ocaml
  type t =
    | Atom of string
    | List of t list
  ```
]
的基础上添加上
- 匹配任意子树的 `Any` 类型
  #chunk(id: <pattern-type-any>)[
    ```ocaml
    | Any
    ```
  ]
- 使用@ast-pattern-match:1[模式] `p` 匹配子树，并在成功时将对应子树绑定给 `name` 的 `Capture (name, p)` 类型 (在 Lisp 中对应着 `@name` 对象)
  #chunk(id: <pattern-type-capture>)[
    ```ocaml
    | Capture of string * t
    ```
  ]

最后组装起来就得到了作为数据的模式类型
#chunk(id: <pattern-type>)[
  ```ocaml
  module Pattern = struct
    <<pattern-type-sexp>>
      <<pattern-type-any>>
      <<pattern-type-capture>>
  end
  ```
]

== 匹配器 <ast-pattern-match:2>

@ast-pattern-match:1[]规定了@ast-pattern-match:1[模式]在 @ocaml 中如何被 @adt @pattern-type[建模]。这本质上是“模式匹配”中的“模式”部分。我们需要找到一种方式，能实际地执行这个“匹配”的过程。

本质上，@add-operands 已经给出了一个标准的函数化实现。但这个实现依赖于特定的@ast-pattern-match:1[模式]行为，因此无法被推广，或者说 @reification。为了解决这个问题，我们需要思考模式匹配的具体实现。其中，数学上，语法树模式匹配函数具有签名 $f: P times T -> op("Option")[C]$，其中 $C$ 是匹配成功时得到的绑定列表，每个绑定由一个名字和一棵输入子树组成，而 $P$ 和 $T$ 分别是@ast-pattern-match:1[模式]和使用 @sexp[]表达的语法树。

根据@dsl-intro[]的思想 (虽然我们不会在这里实现它)，我们应该为业务逻辑抽象成类型，这引导我们将 $op("Option")[C]$ 类型化。在 @ocaml 中，我们把 $C$ 对应的类型命名为 `bindings`，把 $op("Option")[C]$ 对应的类型命名为 `match_result`。

#chunk(id: <match-result-type>)[
  ```ocaml
  type bindings = (string * sexp) list
  type match_result = bindings option
  ```
]

匹配成功时返回 `Some bindings`，没有绑定时返回 `Some []`。匹配失败时返回 `None`。对应的函数签名是 `Pattern.t -> sexp -> match_result`。

模式匹配需要包含两个过程，刻画匹配成功的条件，以及在成功时如何得到绑定。只要对每一个 @pattern-type 的 @adt variants 都规定这两个过程，就可以构造对应的模式匹配。其中，`Atom` 和 @pattern-type-any[`Any`] 的策略已经被默认确定：`Any` 匹配任意子树，`Atom` 只匹配内容相同的原子，两者成功时都返回空绑定。

#chunk(id: <match-sexp-leaf-cases>)[
  ```ocaml
  | Pattern.Any, _ -> Some []
  | Pattern.Atom expected, Atom actual when String.equal expected actual -> Some []
  ```
]

接下来看两条使用子模式的规则。这里以严格的列表匹配为例。`let*` 在这里绑定的是 `Option.bind`，遇到 `None` 就直接返回 `None`，遇到 `Some` 则取出结果继续执行。

- `List [p1; ...; pn]`：把各子模式施加到对应的子树上。输入必须是等长列表，且每一项都匹配成功。成功时，把各项产出的绑定从左到右拼起来。
  #chunk(id: <match-sexp-list-case>)[
    ```ocaml
    | Pattern.List patterns, List nodes -> match_nodes patterns nodes
    ```
  ]

  `match_node` 遇到两个列表就交给 `match_nodes` 处理子节点。如果只有一边先用完，例如用 `(+ @left @right)` 匹配 `(+ 1)`，就会返回 `None`。这个失败沿着 `let*` 传回去，所以先前取到的 `left` 也不会出现在结果里。
  #chunk(id: <match-sexp-nodes>)[
    ```ocaml
    and match_nodes patterns nodes =
      match patterns, nodes with
      | [], [] -> Some []
      | pattern :: patterns, node :: nodes ->
          let* first = match_node pattern node in
          let* rest = match_nodes patterns nodes in
          Some (first @ rest)
      | _ -> None
    ```
  ]
- @pattern-type-capture[`Capture (name, p)`]：把@ast-pattern-match:1[模式] `p` 施加到当前子树上，整体的成败由 `p` 决定。成功时，在 `p` 产出的绑定前面加上当前子树的绑定。
  #chunk(id: <match-sexp-capture-case>)[
    ```ocaml
    | Pattern.Capture (name, inner), node ->
        let* captures = match_node inner node in
        Some ((name, node) :: captures)
    ```
  ]

将这些分支组装成 `match_node`。其余情况匹配失败。

#chunk(id: <match-sexp-node>)[
  ```ocaml
  let rec match_node (pattern : Pattern.t) (input : sexp) =
    match pattern, input with
    <<match-sexp-leaf-cases>>
    <<match-sexp-list-case>>
    <<match-sexp-capture-case>>
    | _ -> None
  ```
]

`match_sexp` 把 `match_node` 和 `match_nodes` 组织成一组互相递归的函数。它接收一个模式和一棵输入树，从根节点开始匹配，最终返回 @match-result-type[`match_result`]。这个函数的实现如下：

#chunk(id: <match-sexp>)[
  ```ocaml
  let match_sexp : Pattern.t -> sexp -> match_result =
    let ( let* ) = Option.bind in
    <<match-sexp-node>>
    <<match-sexp-nodes>>
    in
    match_node
  ```
]

== 回到例子 <ast-pattern-match:3>

现在我们回到@ast-match[这个例子]之中。关键在于，只要我们实现了上述@ast-pattern-match:1[模式]和@ast-pattern-match:2[]，则原本的函数 @add-operands 可以被 @reification 得到，而不需要任意地编写 (虽然客观来说，在这个例子中，它的实现难度是很低的)。

=== 用模式值匹配算术表达式

现在复用 @ast-match[] 里的 @arithmetic-form[`form`]，也就是输入树 `(+ 1 (* 2 3))`。用 @pattern-type[`Pattern.t`] 写出 `(+ @left @right)` (这是原本 @add-operands 做的事情，现在我们将其用系统的模型来组合实现它)。输入树里的 `Atom "+"` 是实际遇到的符号，模式里的 `Pattern.Atom "+"` 规定这个位置应当匹配什么。

#chunk(id: <addition-pattern>)[
  ```ocaml
  let addition =
    Pattern.List [
      Pattern.Atom "+";
      Pattern.Capture ("left", Pattern.Any);
      Pattern.Capture ("right", Pattern.Any);
    ]
  ```
]

首先，我们用 `addition` 匹配 `form`，`left` 得到 `Atom "1"`，`right` 得到整棵 `(* 2 3)`。再把输入换成 `(+ 1)`，列表少了一项，匹配失败。

#chunk(id: <match-addition-pattern>)[
  ```ocaml
  let operands = match_sexp addition form
  (* Some [("left", Atom "1"); ("right", List [Atom "*"; Atom "2"; Atom "3"])] *)

  let incomplete = List [Atom "+"; Atom "1"]
  let incomplete_operands = match_sexp addition incomplete
  (* None *)
  ```
]

再用同一个匹配器和同一棵输入树，只把模式换成 `(+ @left (* @factor1 @factor2))`。
#chunk(id: <addition-with-product-pattern>)[
  ```ocaml
  let addition_with_product =
      Pattern.List [
        Pattern.Atom "+";
        Pattern.Capture ("left", Pattern.Any);
        Pattern.List [
          Pattern.Atom "*";
          Pattern.Capture ("factor1", Pattern.Any);
          Pattern.Capture ("factor2", Pattern.Any);
        ];
      ]


  ```
]
右侧的列表模式要求乘法有两个操作数，并把这两个子树分别绑定给 `factor1` 和 `factor2`。再将这个模式用 @match-sexp 函数匹配 @arithmetic-form，就可以提取出所需要的绑定对象，代码如下：
#chunk(id: <addition-with-product>)[
  ```ocaml
    <<addition-with-product-pattern>>
    let factors = match_sexp addition_with_product form
  (* Some [("left", Atom "1"); ("factor1", Atom "2"); ("factor2", Atom "3")] *)
  ```
]

=== 展开并运行示例

输出目标从 @sexp[]展开 @sexp-type，从@ast-match[]展开 @arithmetic-form，再拼入本卡定义的模式类型、匹配结果类型、匹配器和示例。三个断言分别检查整棵子树的捕捉、操作数缺失时的失败，以及嵌套模式取出的两个因子。

#chunk(id: <ast-pattern-match-main>, target: "ast-pattern-match/main.ml")[
  ```ocaml
  <<sexp-type>>
  <<pattern-type>>
  <<arithmetic-form>>
  <<addition-pattern>>
  <<match-result-type>>
  <<match-sexp>>
  <<match-addition-pattern>>
  <<addition-with-product>>

  let () =
    assert (operands = Some [
      ("left", Atom "1");
      ("right", List [Atom "*"; Atom "2"; Atom "3"]);
    ]);
    assert (incomplete_operands = None);
    assert (factors = Some [
      ("left", Atom "1");
      ("factor1", Atom "2");
      ("factor2", Atom "3");
    ])
  ```
]

#chunk(id: <ast-pattern-match-dune>, target: "ast-pattern-match/dune")[
  ```text
  (executable (name main))
  ```
]

在项目根目录展开并运行本卡的示例。

```sh
./build tangle
opam exec -- dune exec --root out ./ast-pattern-match/main.exe
```
