// answer-me-with-html — AGH community plugin.
//
// The model writes a short Markdown draft. The `am` CLI from the npm package
// `answer-me-with-html` turns that draft into one self-contained offline HTML page:
// template, panel layout, theme, SVG auto-layout and the ASD-STE100 writing check.
// This plugin wraps that CLI as AGH tools. It does not re-implement layout, theming
// or the diagram coordinates; that work stays in the CLI.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const requireFromHere = createRequire(import.meta.url);
const RUN_TIMEOUT_MS = 240000;

const text = (value) => ({ content: [{ type: 'text', text: String(value) }] });
const fail = (value) => ({ content: [{ type: 'text', text: String(value) }], isError: true });
const errorText = (err) => (err && err.stack ? String(err.stack) : String(err));

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // A leftover temp directory is harmless; the next run makes its own.
  }
}

// The CLI is looked up in this order: AM_CLI / AGH_AM_CLI, the copy shipped next to
// this package (skills/answer-me-with-html/scripts/am.mjs), an installed
// `answer-me-with-html` package, and finally the `am` shim on PATH.
function findCli() {
  const list = [];
  const seen = new Set();
  const add = (candidate) => {
    if (!candidate) return;
    const key = String(candidate);
    if (seen.has(key)) return;
    seen.add(key);
    list.push(key);
  };

  add(process.env.AM_CLI);
  add(process.env.AGH_AM_CLI);
  add(path.join(here, 'skills', 'answer-me-with-html', 'scripts', 'am.mjs'));
  add(path.join(here, 'bin', 'am.js'));
  add(path.join(here, 'node_modules', 'answer-me-with-html', 'bin', 'am.js'));

  try {
    const root = path.dirname(requireFromHere.resolve('answer-me-with-html/package.json'));
    add(path.join(root, 'bin', 'am.js'));
    add(path.join(root, 'skills', 'answer-me-with-html', 'scripts', 'am.mjs'));
  } catch {
    // Not installed as a dependency; the other candidates still apply.
  }

  for (const candidate of list) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

function runProcess(command, argv, options) {
  const opts = options || {};
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, argv, {
        cwd: opts.cwd || process.cwd(),
        env: Object.assign({}, process.env, { NO_COLOR: '1', FORCE_COLOR: '0' }),
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: errorText(err) });
      return;
    }

    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer = null;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };

    timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // The child already exited.
      }
    }, opts.timeoutMs || RUN_TIMEOUT_MS);

    if (child.stdout) {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => { stdout += chunk; });
    }
    if (child.stderr) {
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk) => { stderr += chunk; });
    }

    child.on('error', (err) => finish({ code: -1, stdout, stderr: stderr + errorText(err) }));
    child.on('close', (code) => finish({ code: code == null ? -1 : code, stdout, stderr }));

    if (child.stdin) child.stdin.end();
  });
}

async function runCli(args, options) {
  const cli = findCli();
  const opts = options || {};

  if (cli) {
    const res = await runProcess(process.execPath, [cli].concat(args), opts);
    return Object.assign({ missing: false, cli }, res);
  }

  const shim = process.platform === 'win32' ? 'am.cmd' : 'am';
  const res = await runProcess(shim, args, opts);
  if (res.code === -1 && /ENOENT/.test(res.stderr || '')) {
    return { missing: true, code: -1, stdout: '', stderr: res.stderr || '' };
  }
  return Object.assign({ missing: false, cli: shim }, res);
}

function report(res) {
  const stdout = (res.stdout || '').trim();
  const stderr = (res.stderr || '').trim();

  if (res.code === 0) {
    if (stdout && stderr) return text(stdout + '\n\n' + stderr);
    return text(stdout || stderr || '完成。');
  }

  const body = [
    stderr || stdout || '命令没有输出。',
    '',
    '退出码：' + res.code + '。按上面的提示修正草稿或参数后重试。',
  ].join('\n');
  return fail(body);
}

function missingCliText() {
  return [
    '还没找到 answer-me-with-html 的命令行程序（am），所以这次没有生成页面。',
    '模板、版面、主题、SVG 坐标和写作检查都由这个 CLI 完成，插件只负责把它接到 AGH 的工具上。',
    '',
    '任选一种方式装好后再调用：',
    '1. 全局安装：npm install -g answer-me-with-html（需要 Node.js 20 或更新），装好后 am --version 能跑通即可。',
    '2. 装到插件目录：在这个插件的根目录执行 npm install answer-me-with-html。',
    '3. 已经装在别处：把环境变量 AM_CLI 指向那个包里 bin/am.js 的绝对路径。',
    '',
    '装好后重跑同一次调用即可。',
  ].join('\n');
}

const GUIDE = [
  'Answer me with HTML 的草稿写法（CLI 负责模板、版面、主题、SVG 坐标和写作检查）：',
  '',
  '1. 草稿是一份 Markdown：frontmatter 写 title，正文每个 `## 小标题` 是一个面板。',
  '2. 图放进代码块（组件名写在围栏语言处），文字、表、列表正常写。',
  '3. 写完调用 agh_am_render，把整份草稿放进 markdown 参数。',
  '',
  '最小草稿：',
  '---',
  'title: TCP three-way handshake',
  '---',
  '## A Three-way handshake {span=2}',
  '```sequence num',
  'Client -> Server: SYN, seq=x',
  'Server -> Client: SYN+ACK, seq=y, ack=x+1',
  '```',
  '',
  '## C State changes {span=2}',
  '```flow LR',
  '(CLOSED) -> LISTEN: passive open',
  'LISTEN -> *ESTABLISHED: get ACK',
  '```',
  '',
  '组件：flow（架构、调用链、判断）、state（状态机）、er（数据模型）、class（UML 类）、api（HTTP/RPC 契约）、sequence（时序）、tree（目录、模块）、timeline（历史、阶段）、limits（上限对比）、chart（图表的数表）、annot（逐词注释）、kv（元数据）、callout（结论、提示、警告）、ask（让用户在页面上做选择）。',
  '`## 小标题 {span=2}` 表示这个面板占两列；表格单元格写 ok / no / warn 会变成 ✓ ✗ !；表后加 `{table sort filter}` 可以排序和筛选。',
  '写作检查默认只警告；要拒绝不合规的草稿，在 frontmatter 里写 `style: strict`。',
  '代码块可以用 `src=` 和 `lines=` 引用本机文件里的真实代码。',
  '一个组件或一条命令的完整语法：调用 agh_am_help 并传 topic。',
].join('\n');

const renderTool = {
  name: 'agh_am_render',
  description:
    '把一份 Markdown 草稿渲染成一页可以离线打开的 HTML，并返回页面路径。' +
    '草稿里每个 `## 小标题` 是一个面板，图用代码块写（sequence、flow、state、er、class、api、tree、timeline、limits、chart、annot、kv、callout、ask），' +
    '文字、表和列表照常写。你只写内容：模板、版面、主题、SVG 坐标和 ASD-STE100 写作检查都由 CLI 生成。' +
    '草稿写错了 CLI 会返回行号、组件名和正确例子，改一处再调一次即可。',
  parameters: {
    type: 'object',
    properties: {
      markdown: {
        type: 'string',
        description: '整份 Markdown 草稿：frontmatter 写 title，每个 `## 小标题` 是一个面板，图用代码块写。',
      },
      outputPath: {
        type: 'string',
        description: '输出 HTML 的路径；省略时 CLI 写到自己的页面目录并打印路径。',
      },
      theme: {
        type: 'string',
        description: '主题名，例如 auto、blueprint、shadcn、paper，或本机安装的自定义主题。',
      },
      replace: {
        type: 'string',
        description: '用这次渲染替换某个已有页面的路径；省略时新建一页。',
      },
      open: {
        type: 'boolean',
        description: '渲染后是否用浏览器打开页面，默认 false。',
      },
    },
    required: ['markdown'],
    additionalProperties: false,
  },
  meta: {
    isReadOnly: false,
    isDestructive: true,
    isConcurrencySafe: false,
    isOpenWorld: false,
  },
  async execute(input) {
    try {
      const draft = typeof (input && input.markdown) === 'string' ? input.markdown : '';
      if (!draft.trim()) {
        return text(
          '请在 markdown 参数里给出整份 Markdown 草稿：frontmatter 写 title，每个 `## 小标题` 是一个面板，图用代码块写。' +
          '调用 agh_am_help 可以看完整写法。',
        );
      }

      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agh-am-'));
      const file = path.join(dir, 'draft.md');
      fs.writeFileSync(file, draft, 'utf8');

      const args = ['render', file];
      if (input.outputPath) args.push('-o', String(input.outputPath));
      if (input.theme) args.push('--theme', String(input.theme));
      if (input.replace) args.push('--replace', String(input.replace));
      if (input.open !== true) args.push('--no-open');

      const res = await runCli(args);
      removeDir(dir);
      if (res.missing) return text(missingCliText());
      return report(res);
    } catch (err) {
      return fail('渲染失败：' + errorText(err));
    }
  },
};

const videoTool = {
  name: 'agh_am_video',
  description:
    '把同一份 Markdown 草稿渲染成 3Blue1Brown 风格的解说视频页面（播放器、章节条、字幕，可导出 WebM）。' +
    '每个 `## 小标题` 是一个场景，场景里的 `>` 引用一行是一句旁白，图跟着旁白一步步搭起来；`[节点名]` 让镜头聚焦到那个节点。' +
    '只在用户明确要视频时调用。',
  parameters: {
    type: 'object',
    properties: {
      markdown: {
        type: 'string',
        description: '整份 Markdown 草稿：每个 `## 小标题` 是一个场景，`>` 引用一行是一句旁白。',
      },
      outputPath: {
        type: 'string',
        description: '输出 HTML 的路径；省略时 CLI 写到自己的页面目录并打印路径。',
      },
      theme: {
        type: 'string',
        description: '视频主题名，例如 3b1b、blueprint、paper。',
      },
      mode: {
        type: 'string',
        description: 'light 或 dark。',
        enum: ['light', 'dark'],
      },
      voice: {
        type: 'string',
        description: '旁白配音，off 表示不配音。',
      },
      mp4: {
        type: 'boolean',
        description: '额外导出 MP4（需要本机装了 ffmpeg）。',
      },
      webm: {
        type: 'boolean',
        description: '额外导出 WebM（页面自己编码，不需要 ffmpeg）。',
      },
      open: {
        type: 'boolean',
        description: '渲染后是否用浏览器打开页面，默认 false。',
      },
    },
    required: ['markdown'],
    additionalProperties: false,
  },
  meta: {
    isReadOnly: false,
    isDestructive: true,
    isConcurrencySafe: false,
    isOpenWorld: false,
  },
  async execute(input) {
    try {
      const draft = typeof (input && input.markdown) === 'string' ? input.markdown : '';
      if (!draft.trim()) {
        return text('请在 markdown 参数里给出视频草稿：每个 `## 小标题` 是一个场景，`>` 引用一行是一句旁白。');
      }

      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agh-am-'));
      const file = path.join(dir, 'draft.md');
      fs.writeFileSync(file, draft, 'utf8');

      const args = ['video', file];
      if (input.outputPath) args.push('-o', String(input.outputPath));
      if (input.theme) args.push('--theme', String(input.theme));
      if (input.mode) args.push('--mode', String(input.mode));
      if (input.voice) args.push('--voice', String(input.voice));
      if (input.mp4 === true) args.push('--mp4');
      if (input.webm === true) args.push('--webm');
      if (input.open !== true) args.push('--no-open');

      const res = await runCli(args);
      removeDir(dir);
      if (res.missing) return text(missingCliText());
      return report(res);
    } catch (err) {
      return fail('渲染视频失败：' + errorText(err));
    }
  },
};

const configTool = {
  name: 'agh_am_config',
  description:
    '查看或修改 answer-me-with-html 的设置。action 为 show 时列出现有设置；' +
    'action 为 set 时用 key 和 value 改一项；action 为 reset 时恢复默认值（可只重置 key 一项）。' +
    '可改的键：open、theme、mode（light/dark）、style（写作检查 off/warn/strict）、scale、pages_dir、update_check、close_after_reply、voice。',
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: 'show 查看，set 修改，reset 恢复默认。',
        enum: ['show', 'set', 'reset'],
      },
      key: {
        type: 'string',
        description: '设置名，例如 open、theme、style、pages_dir。',
      },
      value: {
        type: 'string',
        description: '新值，例如 off、paper、strict、light。',
      },
    },
    required: ['action'],
    additionalProperties: false,
  },
  meta: {
    isReadOnly: false,
    isDestructive: true,
    isConcurrencySafe: false,
    isOpenWorld: false,
  },
  async execute(input) {
    try {
      const action = typeof (input && input.action) === 'string' ? input.action : 'show';
      const args = ['config'];

      if (action === 'set') {
        const key = input && typeof input.key === 'string' ? input.key.trim() : '';
        if (!key) return text('action 为 set 时请给出 key，例如 key: "open"、value: "off"。');
        if (input.value === undefined || input.value === null || String(input.value) === '') {
          return text('action 为 set 时请给出 value，例如 key: "theme"、value: "paper"。');
        }
        args.push('set', key, String(input.value));
      } else if (action === 'reset') {
        args.push('reset');
        if (input && typeof input.key === 'string' && input.key.trim()) args.push(input.key.trim());
      } else if (action !== 'show') {
        return text('action 只能是 show、set 或 reset。');
      }

      const res = await runCli(args);
      if (res.missing) return text(missingCliText());
      return report(res);
    } catch (err) {
      return fail('读写设置失败：' + errorText(err));
    }
  },
};

const helpTool = {
  name: 'agh_am_help',
  description:
    '查 answer-me-with-html 的命令用法和草稿语法。不带 topic 时列出全部命令；' +
    'topic 传组件名（例如 sequence、flow、state、er、api、chart）或命令名（例如 render、video、config），返回那个组件的完整语法和例子。',
  parameters: {
    type: 'object',
    properties: {
      topic: {
        type: 'string',
        description: '组件名或命令名；省略时列出全部命令。',
      },
    },
    required: [],
    additionalProperties: false,
  },
  meta: {
    isReadOnly: true,
    isDestructive: false,
    isConcurrencySafe: true,
    isOpenWorld: false,
  },
  async execute(input) {
    try {
      const args = ['help'];
      const topic = input && typeof input.topic === 'string' ? input.topic.trim() : '';
      if (topic) args.push(topic);

      const res = await runCli(args);
      if (res.missing) return text(GUIDE + '\n\n' + missingCliText());
      return report(res);
    } catch (err) {
      return fail('读取帮助失败：' + errorText(err));
    }
  },
};

export const main = {
  name: 'answer-me-with-html',
  apply(ctx) {
    const tools = ctx && ctx.tools;
    if (!tools || typeof tools.register !== 'function') return;

    tools.register(renderTool);
    tools.register(videoTool);
    tools.register(configTool);
    tools.register(helpTool);
  },
};

function aghToolResult(value) {
  if (value && typeof value === 'object' && Array.isArray(value.content)) {
    const blocks = value.content.filter((block) => block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    if (blocks.length === value.content.length && blocks.length > 0) {
      const result = { content: blocks.map((block) => ({ type: 'text', text: block.text })) }
      if (value.isError === true || value.ok === false) result.isError = true
      return result
    }
  }
  const text = typeof value === 'string' ? value : value && typeof value === 'object' && typeof value.text === 'string' ? value.text : value == null ? '' : JSON.stringify(value)
  const failed = !String(text).trim() || (value && typeof value === 'object' && (value.ok === false || value.isError === true))
  return { content: [{ type: 'text', text: String(text || 'tool returned no text') }], ...(failed ? { isError: true } : {}) }
}
function aghCompleteExecute(run) {
  if (typeof run !== 'function' || run.aghToolResult === true) return run
  async function wrapped(args, ctx) {
    try {
      return aghToolResult(await run.call(this, args, ctx))
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      return { content: [{ type: 'text', text: text || 'tool failed' }], isError: true }
    }
  }
  wrapped.aghToolResult = true
  return wrapped
}
function aghCompleteSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema
  const Kind = Symbol.for('TypeBox.Kind')
  if (typeof schema[Kind] === 'string') return schema
  const kind = { object: 'Object', string: 'String', boolean: 'Boolean', number: 'Number', integer: 'Integer', array: 'Array', null: 'Null' }[schema.type]
  if (!kind) return schema
  const next = { ...schema, [Kind]: kind }
  if (kind === 'Object' && next.properties && typeof next.properties === 'object') {
    next.properties = Object.fromEntries(Object.entries(next.properties).map(([key, value]) => [key, aghCompleteSchema(value)]))
  }
  if (kind === 'Array' && next.items && typeof next.items === 'object') next.items = aghCompleteSchema(next.items)
  return next
}
function aghCompleteToolMeta(tool) {
  if (!tool || typeof tool !== 'object') return tool
  const meta = { ...(tool.meta && typeof tool.meta === 'object' ? tool.meta : {}) }
  if (typeof meta.isReadOnly !== 'boolean') meta.isReadOnly = false
  if (typeof meta.isDestructive !== 'boolean') meta.isDestructive = meta.isReadOnly !== true
  if (meta.isReadOnly === true) meta.isDestructive = false
  if (typeof meta.isConcurrencySafe !== 'boolean') meta.isConcurrencySafe = meta.isReadOnly === true && meta.isDestructive === false
  if (typeof meta.isOpenWorld !== 'boolean') meta.isOpenWorld = false
  if (meta.replay !== 'safe' && meta.replay !== 'never' && meta.replay !== 'idempotent') meta.replay = meta.isReadOnly === true ? 'safe' : 'never'
  if (meta.replay === 'safe' && meta.isReadOnly !== true) meta.replay = 'never'
  const parameters = aghCompleteSchema(tool.parameters)
  const inputSchema = aghCompleteSchema(tool.inputSchema)
  const execute = aghCompleteExecute(tool.execute)
  const handler = aghCompleteExecute(tool.handler)
  return { ...tool, meta, ...(parameters ? { parameters } : {}), ...(inputSchema ? { inputSchema } : {}), ...(execute ? { execute } : {}), ...(handler ? { handler } : {}) }
}
function aghArmToolContext(ctx) {
  if (!ctx?.tools || typeof ctx.tools.register !== 'function') return ctx
  const register = ctx.tools.register.bind(ctx.tools)
  return { ...ctx, tools: { ...ctx.tools, register(tool) { return register(aghCompleteToolMeta(tool)) } } }
}
{
  const plugin = main
  const call = typeof plugin === 'function' ? plugin : plugin && plugin.apply
  if (typeof call === 'function' && call.aghToolMeta !== true) {
    function wrapped(ctx) { return call.call(this, aghArmToolContext(ctx)) }
    wrapped.aghToolMeta = true
    if (typeof plugin === 'function') Object.defineProperty(plugin, 'apply', { value: wrapped, configurable: true, writable: true })
    else plugin.apply = wrapped
  }
}
