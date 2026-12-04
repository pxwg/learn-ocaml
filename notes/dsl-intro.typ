#import "../reader/book.typ": card-source, chunk
#show: card-source

= 领域特定语言 <dsl-intro>

领域特定的语言。为什么这个很重要？灵感来自#link("https://x.com/Pitometsu/status/2126393931495804978")[这个 X 帖子]，内容如下：

How to write any program in 7 steps:

- write a type system that represents your domain logic
- write a DSL as a computation model which inhabit only allowed states of that type system
- write specification of your problem as a type signature
- generate implementation
- write a performance specification of your program for the target platform as a type signature of compiler of your progect to desired platform
- generate a compiler according to the provided specification
- compile the program

在人工智能时代，这种设计将具有更高的可复利性。
