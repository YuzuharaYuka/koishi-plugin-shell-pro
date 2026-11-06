# shell-pro 开发约定与踩坑记录

本文记录本插件实现时必须遵守的约定，以及已经踩过的坑。修改代码前先读一遍。

## 结构

```text
src/
  index.ts              入口：name / inject / usage / apply
  config.ts             Config、Schema、resolveConfig（运行时夹逼）
  constants.ts          默认值、平台表、全部用户文案 TEXT
  types.ts              共享类型
  utils.ts              ShellError、字符串/权限/时间工具
  core/
    shell.ts            识别 Shell、spawn 参数、cwd/退出码/初始化命令
    validate.ts         别名展开、危险字符与白名单校验
    env.ts              子进程环境变量构建
    encoding.ts         代码页探测与按命令编码解析
    sentinel.ts         哨兵创建与输出解析
  services/
    session-manager.ts  会话生命周期、进程树清理、PID 文件
    executor.ts         队列、超时、心跳、输出上限、历史、审计
  handlers/shell.ts     指令注册与权限检查
  render/output.ts      结果格式化、分片、合并转发
test/                   纯函数单测 + 可选真实 Shell 集成测试
```

入口只做装配：解析配置、创建 manager/executor、注册指令、在 `dispose` 时释放会话。业务逻辑不要写回 `index.ts`。

## 文案

- 所有用户可见文案集中在 `src/constants.ts` 的 `TEXT`，不要在业务文件里写中文字符串。
- 中文使用全角标点；日志用 `[模块] 动作: 值`，数值与耗时用半角括号。模块名如 `[会话]`、`[进程]`、`[执行]`、`[输出]`、`[指令]`、`[配置]`、`[编码]`、`[安全]`、`[审计]`、`[消息]`。
- 审计与 debug 日志里的命令必须经过 `redactSensitive()`，避免把密码、Token、Authorization 写进日志。
- 错误信息必须给出下一步动作，不暴露栈、类名或内部对象。
- 用户可见的完整句子以句号结尾；列表头用半角冒号，不带句号。

## 配置

新增一个配置项通常要改 6 处，缺一不可：

1. `src/config.ts` 的 `Config` 接口；
2. 对应的 `Schema` 字段（分组、默认值、范围、描述首行加粗）；
3. `resolveConfig` 的默认值与运行时夹逼；
4. `readme.md` 的配置表（按用途分组、三列）；
5. 受影响的测试（`test/config.test.ts` 优先）；
6. 如涉及平台差异，补 `constants.ts` 的平台表并写进本文。

原则：

- 配置面板按用途分组，组名简短；组内先开关/枚举，再数值/表格，具体顺序可按调整频率调整。
- 配置面板的 min/max 不是安全边界；`resolveConfig` 必须再夹逼一次，兼容手改 yml 与旧配置。
- 默认值选最保守的；会放宽权限或泄漏环境的开关默认关闭。
- 历史配置键不要直接删除；先迁移并 warn，再在下一个大版本移除。
- 旧数字配置保留兼容，不要改成只有枚举能表达。

## 哨兵协议（别再踩）

每条命令按顺序写入：

```text
echo <begin>
<用户命令>
<exit 命令>        # echo <exit><exitCode>
echo <cwd>
<cwd 命令>         # echo %CD% / $PWD.Path / pwd
echo <end>
```

输出解析只认 `<begin>` 之后、`<end>` 之前的内容；`<exit>` 与 `<cwd>` 各自占一行。不要假设命令输出一定以换行结尾，也不要用“最后一个非空行”猜 cwd。

**超时后必须重启会话。** 1.x 只移除监听、不中断命令，导致上一条命令的哨兵被下一条命令的监听命中，之后所有结果永久错位一条。`onTimeout: interrupt` 只作为实验选项，文档必须标注可能错位。

## 平台编码（别再踩）

- 原生工具（`ipconfig`、`ping`、`tasklist`）按控制台 OEM 代码页输出；`chcp 65001` 不会改变它们已经使用的编码。
- Windows 不要默认 `utf8`；回退 `gbk`，并通过 `chcp` / `[Console]::OutputEncoding.CodePage` 探测。macOS/Linux 默认 `utf8`，不要照搬 gbk。
- 解码放在命令结束后一次性做；哨兵是 ASCII，可以在原始 Buffer 里扫描，不要先解码再找哨兵。
- `commandEncodings` 只用于覆盖个别命令；不要把 Windows 的 gbk 默认值带到 macOS/Linux。

## 进程与会话（别再踩）

- Windows 用 `taskkill /PID <pid> /T /F` 杀整棵树；macOS/Linux 用 `detached: true` + `process.kill(-pid, 'SIGKILL')`，失败再回退单杀。
- PID 文件按 Koishi 进程分文件：`temp/shell-pro/<ownerPid>.json`。不要所有实例共用一个文件。
- 清理残留只在 `cleanupOrphans: true` 时做，并且跳过 owner 仍存活的文件。
- **会话键不是会话身份。** 超时重启时，旧进程的 `close` 事件可能在新会话创建之后才到；`handleClose` 必须比较 `sessions.get(key) === entry`，否则会把新会话从 map 里删掉，造成进程泄漏。`destroy` 删除 map 时也要做同样的身份检查。
- 销毁去重按 PID，不要按会话键；同一键在重启期间可能同时存在旧/新两个进程。
- `dispose` 必须等待所有进行中的销毁任务，不能只遍历当前 map。
- 探测编码的子进程要移除监听、`destroy()` 两个流并 `unref()`，否则测试/热重载会留下句柄。

## 队列与输出

- 同一会话串行执行；`queueLimit` 是等待队列上限，不是并发数。
- 超时/字节超限/进程关闭都可能结束一条命令，`finish` 必须幂等。
- `maxOutputBytes` 是内存硬上限，超限要终止命令；`maxOutputLength` 只截断展示。
- stdout 与 stderr 分开累积会丢失时序；展示时先说明这是 stderr，不要假装是完整交错输出。
- 发送失败不能阻塞执行结果；所有 `session.send` 都用 `safeSend` 包裹。

## 转发

- `FORWARD_SUPPORTED_PLATFORMS`（当前为 OneBot）且 `mergeForward` 开启时始终使用 `h('message', { forward: true }, ...)`，短输出也走转发；其他情况一律纯文本分段。
- `chunkSize` 只决定何时拆段，不决定是否转发；为 0 时使用平台默认上限，非 0 时取它与平台上限的较小值，不能突破平台上限。
- 每 99 段合并为一条转发消息，超过 99 段继续发送下一条。
- 合并转发失败时从已发送位置回退逐条，避免重复发送。
- 分片长度按平台上限，不产生空片；片间保留间隔。

## 环境变量

- 默认 allowlist，不继承 `process.env`；`DEFAULT_ENV` 补非交互设置（`NO_COLOR`、`GIT_PAGER` 等）。
- `inheritEnv: true` 是逃生开关，默认关闭，文档必须说明密钥风险。
- 配置里的 `env` 值按 secret 处理，不写日志。

## 测试

```bash
node ../../node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
node --test -r esbuild-register test/*.test.ts
SHELL_PRO_INTEGRATION=1 node --test -r esbuild-register test/integration.test.ts
```

- 纯函数优先级：`validate`、`sentinel`、`render`、`config`、`env`。
- 集成测试必须自然退出；如果挂起，先查 `_getActiveHandles()` 里的 `ChildProcess`，再查会话 map 与 `handleClose` 的身份比较。
- 不在测试里使用 `--test-force-exit` 掩盖泄漏。

## 发布前

1. `tsc --noEmit` 通过；
2. 单元测试与集成测试通过，进程自然退出；
3. `yarn build shell-pro` 成功，`lib/index.js` 与 `lib/*.d.ts` 由同一份源码生成；
4. readme 配置表与 `config.ts` 一一对应；
5. 不提交 `test/*.log`、`.tscheck`、临时诊断脚本。
