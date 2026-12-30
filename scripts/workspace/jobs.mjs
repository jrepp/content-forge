// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const auditWorkerPath = fileURLToPath(new URL('./audit-worker.mjs', import.meta.url));

export function runModAuditWorker(packConfig, {author = 'Workspace Job', label = '', signal} = {}) {
    return new Promise((resolve, reject) => {
        execFile(
            process.execPath,
            [auditWorkerPath, JSON.stringify(packConfig), String(author), String(label)],
            {signal, maxBuffer: 16 * 1024 * 1024, timeout: 180000},
            (error, stdout, stderr) => {
                if (error) {
                    const detail = String(stderr || '').trim();
                    reject(new Error(detail || error.message));
                    return;
                }
                try {
                    const parsed = JSON.parse(String(stdout || '').trim());
                    resolve(parsed.scan);
                } catch (parseErr) {
                    reject(new Error(`Invalid mod-audit worker response: ${parseErr.message}`));
                }
            }
        );
    });
}

export class WorkspaceEventHub {
    constructor() {
        this.clients = new Set();
    }

    subscribe(req, res, person = null) {
        res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store',
            'Connection': 'keep-alive',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer'
        });
        const client = {
            id: randomUUID(),
            res,
            actor: person?.id || null,
            timer: setInterval(() => {
                try { res.write(': keepalive\n\n'); }
                catch { cleanup(); }
            }, 25000)
        };
        client.timer.unref?.();
        const cleanup = () => {
            if (!this.clients.has(client)) return;
            this.clients.delete(client);
            clearInterval(client.timer);
            try { res.end(); } catch {}
        };
        this.clients.add(client);
        req.on('close', cleanup);
        res.on('error', cleanup);
        const hello = JSON.stringify({
            type: 'connected',
            clientId: client.id,
            actor: person ? {id: person.id, name: person.name, role: person.role} : null,
            at: new Date().toISOString()
        });
        res.write(`data: ${hello}\n\n`);
        return client;
    }

    emit(type, payload = {}) {
        if (!this.clients.size) return 0;
        const message = `data: ${JSON.stringify({type, at: new Date().toISOString(), ...payload})}\n\n`;
        let sent = 0;
        for (const client of [...this.clients]) {
            try {
                client.res.write(message);
                sent++;
            } catch {
                clearInterval(client.timer);
                this.clients.delete(client);
            }
        }
        return sent;
    }

    closeAll() {
        for (const client of [...this.clients]) {
            clearInterval(client.timer);
            try { client.res.end(); } catch {}
        }
        this.clients.clear();
    }
}

export class WorkspaceJobRunner {
    constructor(store, events = null) {
        this.store = store;
        this.events = events;
        this.active = new Map();
        this.activeByKind = new Map();
        this.recoveredCount = this.store.recoverInterruptedJobs();
    }

    enqueue({kind, label = '', author = null, actorName = 'Local Author', params = {}}, workerFn) {
        if (!kind || typeof kind !== 'string') throw new Error('Job kind is required');
        if (this.activeByKind.has(kind)) {
            const err = new Error(`A ${kind} job is already running (${this.activeByKind.get(kind)})`);
            err.code = 'JOB_CONFLICT';
            throw err;
        }
        const job = {
            schema: 1,
            id: randomUUID(),
            kind,
            label: String(label || kind).slice(0, 120),
            author,
            actorName,
            params,
            status: 'running',
            progress: 'Starting background task',
            startedAt: new Date().toISOString()
        };
        this.store.upsertJob(job);
        this.events?.emit('job:updated', {job});

        const controller = new AbortController();
        const reportProgress = (progress, extra = {}) => {
            job.progress = String(progress || '').slice(0, 240);
            Object.assign(job, extra);
            this.store.upsertJob(job);
            this.events?.emit('job:updated', {job});
        };

        const promise = Promise.resolve()
            .then(() => workerFn({signal: controller.signal, reportProgress, job}))
            .then(result => {
                job.status = 'complete';
                job.progress = 'Complete';
                if (result !== undefined) job.result = result;
            })
            .catch(error => {
                if (controller.signal.aborted) {
                    job.status = 'cancelled';
                    job.error = job.cancelReason || 'Cancelled by operator';
                } else {
                    job.status = 'failed';
                    job.error = error?.message || String(error);
                }
            })
            .finally(() => {
                job.finishedAt = new Date().toISOString();
                this.active.delete(job.id);
                if (this.activeByKind.get(kind) === job.id) this.activeByKind.delete(kind);
                this.store.upsertJob(job);
                this.events?.emit('job:updated', {job});
            });

        this.active.set(job.id, {job, controller, promise});
        this.activeByKind.set(kind, job.id);
        return job;
    }

    cancel(id, byName = 'operator') {
        const entry = this.active.get(String(id || ''));
        if (!entry) throw new Error('Job is not currently running');
        entry.job.cancelReason = `Cancelled by ${byName}`;
        entry.controller.abort();
        return {ok: true, id: entry.job.id, status: 'cancelling'};
    }

    async shutdown() {
        for (const entry of this.active.values()) {
            entry.job.cancelReason = 'Server shutting down';
            entry.controller.abort();
        }
        await Promise.allSettled([...this.active.values()].map(entry => entry.promise));
    }
}
