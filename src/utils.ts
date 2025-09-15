// src/utils.ts

import { Config } from './config'

export function expandAlias(command: string, aliasMap: Map<string, string>): string {
    const trimmedCommand = command.trim();
    if (aliasMap.has(trimmedCommand)) {
        return aliasMap.get(trimmedCommand);
    }
    const parts = trimmedCommand.split(/\s+/);
    const prefix = parts[0];
    if (aliasMap.has(prefix)) {
        const expandedPrefix = aliasMap.get(prefix);
        const args = parts.slice(1);
        return [expandedPrefix, ...args].join(' ');
    }
    return command;
}

export function validateCommand(command: string, config: Config): { error?: string } {
    if (!config.whitelist?.length) {
        return {};
    }

    const chainOperators = ['&&', '||', ';', '|'];
    if (chainOperators.some(op => command.includes(op))) {
        return { error: '错误: 出于安全考虑，非超级用户禁止使用命令链操作符 (&&, ||, ;, |)。' };
    }

    const redirectOperators = ['>', '<'];
    if (redirectOperators.some(op => command.includes(op))) {
        return { error: '错误: 出于安全考虑，非超级用户禁止使用重定向操作符 (>, <)。' };
    }

    const allowedCommands = new Set(config.whitelist.map(item => item.command));
    const commandToRun = command.trim().split(' ')[0];

    if (!commandToRun) {
        return { error: '错误: 无效的空命令。' };
    }

    if (!allowedCommands.has(commandToRun)) {
        return { error: `错误: 命令 "${commandToRun}" 不在白名单中，已拒绝执行。` };
    }

    return {};
}