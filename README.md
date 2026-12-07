# Answer me with HTML（AGH 社区插件）

难的问题不要用一堵文字墙回答，用一页能读的 HTML 回答。

模型只写一份短的 Markdown 草稿，`answer-me-with-html` 的命令行程序（`am`）把它变成一页 HTML：选模板、排面板、套主题、用 dagre 排图、算时序图的间距，最后过一遍 ASD-STE100 写作检查。模型写 HTML 时要写的 SVG 坐标、CSS 和标签都不用再写，输出 token 约是手写的八分之一。

## 它长什么样

```markdown
---
title: TCP three-way handshake
---
## A Three-way handshake {span=2}
```sequence num
Client -> Server: SYN, seq=x
Server -> Client: SYN+ACK, seq=y, ack=x+1
Client -> Server: ACK, ack=y+1
```

## C State changes {span=2}
```flow LR
(CLOSED) -> LISTEN: passive open
LISTEN -> *ESTABLISHED: get ACK
```
```

这些就是模型要写的全部内容。生成的页面是一个 `.html` 文件，没有 CDN、没有网络字体，离线能打开，发给别人也能打开。

## 用之前

需要 Node.js 20 或更新，并且先装好这个插件的命令行程序。任选一种：

```bash
npm install -g answer-me-with-html     # 之后 am --version 能跑通即可
```

或者在这个插件的根目录执行 `npm install answer-me-with-html`。已经装在别处时，把环境变量 `AM_CLI` 指向那个包里 `bin/am.js` 的绝对路径。

没装好也不会报错：工具会返回一段说明，说清去哪里装、装完重跑同一次调用即可。

## 工具

| 工具 | 做什么 |
| :--- | :--- |
| `agh_am_render` | 把草稿渲染成一页 HTML，返回页面路径；草稿写错时返回行号、组件名和正确例子 |
| `agh_am_video` | 把同一份草稿渲染成 3Blue1Brown 风格的解说视频页面，`>` 引用的一行是一句旁白 |
| `agh_am_config` | 查看、修改、恢复默认设置 |
| `agh_am_help` | 查命令用法和一个组件的完整语法 |

## 草稿里能用的组件

`flow`（架构、调用链、判断）、`state`（状态机）、`er`（数据模型）、`class`（UML 类）、`api`（HTTP/RPC 契约）、`sequence`（时序）、`tree`（目录、模块）、`timeline`（历史、阶段）、`limits`（上限对比）、`chart`（图表的数表）、`annot`（逐词注释）、`kv`（元数据）、`callout`（结论、提示、警告）、`ask`（让用户在页面上做选择），另外还有代码块、表、列表和段落。

- `## 小标题 {span=2}` 让这个面板占两列。
- 表格单元格写 `ok` / `no` / `warn` 会变成 ✓ ✗ !；表后加 `{table sort filter}` 可以排序和筛选。
- 代码块可以用 `src=` 和 `lines=` 引用本机文件里的真实代码，页面上的代码就是真代码。
- 写作检查默认只警告；在 frontmatter 里写 `style: strict` 可以拒绝不合规的草稿。

## 设置

| 键 | 作用 |
| :--- | :--- |
| `open` | 渲染后用浏览器打开页面 |
| `theme` | 默认主题：`blueprint`、`shadcn`、`paper` |
| `mode` | `light` 或 `dark` |
| `style` | 写作检查：`off`、`warn`、`strict` |
| `scale` | 页面字号，图和图表一起变大 |
| `pages_dir` | 页面输出目录 |
| `update_check` | 是否在后台检查新版本 |
| `close_after_reply` | 复制回复后关闭标签页 |
| `voice` | 视频旁白 |

例子：`agh_am_config` 传 `action: "set"`、`key: "open"`、`value: "off"`。恢复默认传 `action: "reset"`。

页面默认写到 `~/.answer-me-with-html/pages/`，用 `outputPath` 可以指定别处。

## 许可

MIT。页面里可以嵌入的 Bangers 字体按 SIL Open Font License 1.1 提供。
