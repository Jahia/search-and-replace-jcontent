/**
 * The Jahia under test, over HTTP: GraphQL as a given user, and Groovy as root through the tools console,
 * the one endpoint that returns the value of a script (the provisioning API returns only its status).
 *
 * Uses node:http rather than fetch: fetch gives up after 300 seconds without response headers, and a scan
 * of a large site can take longer.
 */
import http from 'node:http';
import https from 'node:https';
import {readFileSync} from 'node:fs';

/**
 * Sends one request and resolves with its status, headers, body and duration, whatever the status.
 *
 * @param {string} url the full URL.
 * @param {{method?: string, headers?: Record<string, string>, body?: string, auth?: {username: string, password: string}}} options
 * @returns {Promise<{status: number, headers: import('node:http').IncomingHttpHeaders, body: string, bytes: number, ms: number}>}
 */
export function request(url, {method = 'GET', headers = {}, body, auth} = {}) {
    const target = new URL(url);
    const client = target.protocol === 'https:' ? https : http;
    const allHeaders = {...headers};
    if (auth) {
        allHeaders.Authorization = 'Basic ' + Buffer.from(`${auth.username}:${auth.password}`).toString('base64');
    }
    if (body !== undefined) {
        allHeaders['Content-Length'] = String(Buffer.byteLength(body));
    }
    return new Promise((resolve, reject) => {
        const start = performance.now();
        const req = client.request(target, {method, headers: allHeaders}, res => {
            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => {
                const buffer = Buffer.concat(chunks);
                resolve({
                    status: res.statusCode,
                    headers: res.headers,
                    body: buffer.toString('utf8'),
                    bytes: buffer.length,
                    ms: performance.now() - start
                });
            });
            res.on('error', reject);
        });
        req.on('error', reject);
        if (body !== undefined) {
            req.write(body);
        }
        req.end();
    });
}

const ENTITIES = {amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' '};

function unescapeHtml(text) {
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
        if (code[0] === '#') {
            return String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10));
        }
        return ENTITIES[code.toLowerCase()] ?? entity;
    });
}

export class Jahia {
    /**
     * @param {string} url the root URL of Jahia, such as http://localhost:8080.
     * @param {string} rootPassword the password of root, for the Groovy console.
     */
    constructor(url, rootPassword) {
        this.url = url.replace(/\/$/, '');
        this.origin = new URL(this.url).origin;
        this.root = {username: 'root', password: rootPassword};
        this.consoleCookie = null;
        this.consoleToken = null;
    }

    /**
     * Sends one GraphQL operation as `user`, and fails on an HTTP or GraphQL error.
     *
     * @returns {Promise<{data: any, ms: number, bytes: number}>} the data, the time to the last byte, the size of the body.
     */
    async graphql(user, query, variables = {}) {
        const response = await request(`${this.url}/modules/graphql`, {
            method: 'POST',
            auth: user,
            headers: {Origin: this.origin, 'Content-Type': 'application/json'},
            body: JSON.stringify({query, variables})
        });
        if (response.status !== 200) {
            throw new Error(`GraphQL answered ${response.status}: ${response.body.slice(0, 300)}`);
        }
        const body = JSON.parse(response.body);
        if (body.errors) {
            throw new Error(`GraphQL error: ${body.errors.map(error => error.message).join('; ')}`);
        }
        return {data: body.data, ms: response.ms, bytes: response.bytes};
    }

    /**
     * Runs a Groovy script file as root, with each `@KEY@` token replaced, and returns what the script returns.
     *
     * @param {string} file the path of the script.
     * @param {Record<string, string|number>} tokens the values of its tokens.
     */
    async groovy(file, tokens = {}) {
        let script = readFileSync(file, 'utf8');
        for (const [key, value] of Object.entries(tokens)) {
            script = script.replaceAll(`@${key}@`, String(value));
        }
        const missing = script.match(/@[A-Z_]+@/);
        if (missing) {
            throw new Error(`${file}: no value for the token ${missing[0]}`);
        }
        if (!this.consoleToken) {
            await this.openConsole();
        }
        const response = await request(`${this.url}/modules/tools/groovyConsole.jsp`, {
            method: 'POST',
            auth: this.root,
            headers: {Origin: this.origin, 'Content-Type': 'application/x-www-form-urlencoded', Cookie: this.consoleCookie},
            body: new URLSearchParams({toolAccessToken: this.consoleToken, runScript: 'true', script}).toString()
        });
        this.readConsoleSession(response);
        const output = response.body.match(/<pre[^>]*>([\s\S]*?)<\/pre>/);
        if (response.status !== 200 || !output) {
            throw new Error(`Groovy console answered ${response.status} for ${file}: ${response.body.slice(0, 500)}`);
        }
        return unescapeHtml(output[1]).trim();
    }

    /** Runs a script that returns JSON, and parses it. */
    async groovyJson(file, tokens = {}) {
        const output = await this.groovy(file, tokens);
        try {
            return JSON.parse(output);
        } catch {
            throw new Error(`${file} did not return JSON: ${output.slice(0, 1000)}`);
        }
    }

    async openConsole() {
        const response = await request(`${this.url}/modules/tools/groovyConsole.jsp`, {auth: this.root});
        if (response.status !== 200) {
            throw new Error(`Groovy console answered ${response.status}: check JAHIA_URL and SUPER_USER_PASSWORD`);
        }
        this.readConsoleSession(response);
        if (!this.consoleToken) {
            throw new Error('Groovy console: no toolAccessToken in the page');
        }
    }

    /** Keeps the session cookie and the next token of the console: a token belongs to a session. */
    readConsoleSession(response) {
        const cookies = (response.headers['set-cookie'] || []).map(cookie => cookie.split(';')[0]);
        if (cookies.length > 0) {
            this.consoleCookie = cookies.join('; ');
        }
        const token = response.body.match(/name="toolAccessToken"\s+value="([^"]+)"/);
        if (token) {
            this.consoleToken = token[1];
        }
    }
}
