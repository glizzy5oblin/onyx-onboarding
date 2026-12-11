# Layers and the shell

Every command you run sits on a stack of layers. When something breaks, the bug almost always lives in one specific layer, and naming the layer is half of fixing it.

:::diagram steps The software stack, top to bottom
per_row: 4
step: L7 Your code | scripts, prompts, tool definitions
step: L6 Runtime | Node, Python; Electron for Modesty's desktop
step: L5 Libraries | node_modules, crates, pip packages
step: L4 The shell | bash, zsh, PowerShell
step: L3 Operating system | Linux, Windows: processes, files, network
step: L2 CPU instructions | x86-64, ARM64
step: L1 Silicon | voltage as 1s and 0s
:::

Each layer only talks to the one below it, through a defined interface. A `.js` file is inert text until a runtime reads it. A binary built for ARM64 won't run on an x86-64 machine without translation. "Works on my machine" bugs usually breed in the libraries layer, where different versions behave differently.

## The shell: how an agent touches the world

Modesty's agent doesn't have hands; it has a shell. Every tool call ultimately becomes: start this program, give it input, read its output, check whether it succeeded.

When you type `grep -n "error" log.txt`, the shell finds a program called `grep`, hands it the arguments, runs it as a new process and waits. A few commands, like `cd`, are built into the shell itself, because changing directory has to change the shell's own state.

## Three streams and an exit code

| Channel | Number | Carries |
|---|---|---|
| stdin | 0 | Input flowing in (the keyboard, or a pipe) |
| stdout | 1 | Normal output: the actual answer |
| stderr | 2 | Errors and diagnostics, kept separate on purpose |
| exit code | — | `0` means success; anything else is a failure |

> **Check exit codes, not text.** Output wording changes between versions; the exit code is the operating system's answer to "did it work?" A robust tool wrapper keys off `exit code == 0`.

## Pipes and operators

| Operator | Meaning |
|---|---|
| `a \| b` | Pipe: a's stdout becomes b's stdin |
| `a && b` | Run b only if a **succeeded**: the gate |
| `a \|\| b` | Run b only if a **failed**: the fallback |
| `a ; b` | Run a, then b, no matter what |
| `a &` | Run a in the background |
| `cmd > f` | Write stdout to file f (**overwrite**) |
| `cmd >> f` | Add stdout to the end of f (**append**) |
| `cmd 2> f` | Write only stderr to f; `2>&1` merges errors into stdout |

Each program does one small thing; pipes chain them into a pipeline: `cat clients.txt | grep active | wc -l` counts active clients.

`&&` is the agent's seatbelt: in `cargo test && echo PASS`, PASS prints only if the tests passed. The moment a step fails, the chain stops, instead of carrying on from a broken state.

## Environment variables and PATH

The shell carries named values, the **environment**, and every program it starts inherits them. The most important is `PATH`: the list of folders the shell searches, in order, for the program you named. "Command not found" is almost always a PATH problem, not a missing program. Because the environment is inherited, it is also where secrets often live, which is why Modesty keeps its secrets in an encrypted vault and hands tools a *handle* (`secret://scope/name`) instead of the value.

## Practice lab

Work through the lab here. The simulated shell supports the commands in this lesson (not `$?` or `2>`). **Turn every task green to unlock the next lesson.**

{{lab:shell}}
