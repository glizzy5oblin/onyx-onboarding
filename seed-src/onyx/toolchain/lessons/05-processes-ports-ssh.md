# Processes, ports, SSH, and putting it together

## Processes

A running program is a **process**, with a process ID (**PID**). The operating system schedules processes and gives each its own memory; a process can start child processes. When Modesty runs a tool, it starts a child process and waits for its exit code.

- `ps aux` lists processes.
- `kill <pid>` asks one to stop (SIGTERM); `kill -9 <pid>` forces it (SIGKILL). Ask politely first.

## Ports: numbered doors

An IP address finds the machine; a **port** finds the program on it. Only one process can hold a port at a time, so "address already in use" usually means an earlier run is still alive.

| Address | Who | Reachable from |
|---|---|---|
| `127.0.0.1:8012` on onyx-linux | Barbatos | onyx-linux only |
| `onyx-linux:8010` | The door in front of Barbatos | The private network (Tailscale) |
| `127.0.0.1:8790` on a PC | That PC's Modesty gateway | That PC only |

`127.0.0.1` (localhost) means **this machine only**. `0.0.0.0` means **every network interface**, which can expose a service far more widely than you meant. Common ports: 22 SSH, 80 HTTP, 443 HTTPS.

## SSH: a secure shell on another machine

SSH gives you a shell on a remote machine over an encrypted connection. With **key-based login**, you keep a **private key** and the server holds your **public key**. The server sends a challenge that only your private key can answer: no password crosses the network, and the private key never leaves your machine.

```
ssh jeff@onyx-linux                 # over Tailscale, key login
tmux attach -t work                 # reattach a long-running session
systemctl --user status barbatos    # check a service
```

- **tmux** keeps a session running on the server after you disconnect. Close an SSH connection and the processes it started normally die; inside tmux they keep going.
- **systemd** runs real services. Barbatos is a systemd user service that starts at boot and restarts itself if it fails. **Only Jeff starts, stops or restarts production services.**

## Putting it together: an agent's task, step by step

The task: *find every place we classify Box 12 and add a guard.*

:::diagram steps Every layer doing its job
per_row: 4
step: 1. Locate | `rg -n "box_?12" src/`
step: 2. Branch | `git switch -c nicho/box12-guard`
step: 3. Edit | the agent proposes; you confirm
step: 4. Verify | `cargo test --workspace && echo PASS`
step: 5. Stage + commit | stage by name; a Conventional Commit
step: 6. Push | `git push -u origin nicho/box12-guard`
step: 7. Review | PR on Gitea, green CI, Jeff squash-merges
step: Nothing deploys | production is a manual pull
:::

Every layer from lesson 1 is doing its job: the shell starts each program, the OS schedules them, cargo runs the tests, git records the snapshot, and the **exit code at step 4 is the gate** that decides whether the work continues. In Modesty, step 3 is also a gate: the policy asks a person to confirm before any file changes.

Mark this lesson complete to finish the lessons.
