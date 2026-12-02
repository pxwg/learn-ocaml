#import "../reader/book.typ": card-source, chunk
#show: card-source

= 第一个 OCaml 示例 <first-example>

只是一个样例。`double` 接收一个整数并将它乘以二。下面的 `<<double>>` 将定义插入可执行文件。

#chunk(id: <double>)[
  ```ocaml
  let double x = x * 2
  ```
]

#chunk(id: <main>, target: "first-example/main.ml")[
  ```ocaml
  <<double>>

  let () = Printf.printf "%d\n" (double 21)
  ```
]

#chunk(id: <example-project>, target: "dune-project")[
  ```text
  (lang dune 3.24)
  (name learning_examples)
  ```
]

#chunk(id: <example-build>, target: "first-example/dune")[
  ```text
  (executable (name main))
  ```
]
