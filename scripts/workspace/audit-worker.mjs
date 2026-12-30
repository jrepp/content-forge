// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {ModAudit} from './mod-audit.mjs';

const [rawConfig, author = 'Workspace Job', label = ''] = process.argv.slice(2);
if (!rawConfig) {
    process.stderr.write('Missing ModAudit config argument\n');
    process.exit(1);
}

const config = JSON.parse(rawConfig);
const audit = new ModAudit(config);
try {
    const scan = Number(audit.scan(author, label));
    process.stdout.write(JSON.stringify({scan}) + '\n');
} finally {
    audit.close();
}
