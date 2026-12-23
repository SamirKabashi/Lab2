// Demo mode: answers every axios request in the browser. No backend or database.
import axios, { AxiosRequestConfig } from 'axios';

export const isDemo = process.env.REACT_APP_DEMO === 'true';
export const demoLogin = { email: 'demo@demo.com', password: 'demo123' };

const KEY = 'demo-state';
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const person = (username: string, displayName: string, bio: string): any =>
    ({ username, displayName, bio, image: undefined, photos: [] });
const event = (id: string, title: string, category: string, city: string, inDays: number, host: string, going: string[]): any =>
    ({ id, title, category, city, venue: title, date: day(inDays), hostUsername: host, isCancelled: false,
       description: `Sample event: ${title}`, going: [host, ...going] });

const seed = () => ({
    users: [person('demo', 'Samir Kabashi', 'Software Engineer & Web Developer'), person('arta', 'Arta', 'Sample profile'), person('blendi', 'Blendi', 'Sample profile')],
    events: [
        event('1', 'Sunny Hill Festival', 'SunnnyHillFestival', 'Prishtina', 7, 'arta', ['demo']),
        event('2', 'Visit to Prizren Castle', 'Kalaja Prizrenit', 'Prizren', 14, 'demo', ['blendi']),
        event('3', 'Movie night', 'cineplexx', 'Prishtina', 3, 'blendi', []),
        event('4', 'Weekend in Durres', 'travelToDurres', 'Durres', 30, 'arta', ['blendi']),
    ],
    follows: [['arta', 'demo'], ['blendi', 'demo'], ['demo', 'blendi']] as string[][], // [follower, followed]
    comments: {} as Record<string, any[]>,
});

export const db: ReturnType<typeof seed> = JSON.parse(sessionStorage.getItem(KEY) || 'null') || seed();
export const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage full */ } };

const ME = 'demo';
const find = (username: string) => db.users.find(u => u.username === username);
const profile = (username: string) => ({
    ...find(username),
    followersCount: db.follows.filter(f => f[1] === username).length,
    followingCount: db.follows.filter(f => f[0] === username).length,
    following: db.follows.some(f => f[0] === ME && f[1] === username),
});
const activity = (e: any) => ({ ...e, attendees: e.going.map(profile) });

const token = () => `demo.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 86400 }))}.demo`;
const account = () => ({ username: ME, displayName: find(ME).displayName, image: find(ME).image, token: token() });

const toDataUrl = (file: Blob) => new Promise<string>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
});

async function route(method: string, path: string, q: URLSearchParams, body: any): Promise<[number, any, any?]> {
    const [root, id, action] = path.split('/');
    const ok: [number, any] = [200, {}];

    if (root === 'account') {
        if (id === 'login') return body.email === demoLogin.email && body.password === demoLogin.password
            ? [200, account()] : [401, `Use ${demoLogin.email} / ${demoLogin.password}`];
        if (id === 'register') return [400, { errors: { demo: ['Registration is disabled in the demo'] } }];
        return [200, account()];
    }
    if (root === 'activities') {
        const e = db.events.find(x => x.id === id);
        if (method === 'get' && !id) {
            const from = new Date(q.get('startDate') || Date.now());
            const list = db.events.filter(x => new Date(x.date) >= from
                && (!q.get('isGoing') || x.going.includes(ME))
                && (!q.get('isHost') || x.hostUsername === ME))
                .sort((a, b) => +new Date(a.date) - +new Date(b.date));
            const page = Number(q.get('pageNumber') || 1), size = Number(q.get('pageSize') || 10);
            return [200, list.slice((page - 1) * size, page * size).map(activity), {
                pagination: JSON.stringify({ currentPage: page, itemsPerPage: size, totalItems: list.length, totalPages: Math.ceil(list.length / size) })
            }];
        }
        if (method === 'post' && !id) { db.events.push({ ...body, hostUsername: ME, isCancelled: false, going: [ME] }); return ok; }
        if (!e) return [404, 'Not found'];
        if (method === 'get') return [200, activity(e)];
        if (method === 'put') Object.assign(e, body);
        if (method === 'delete') db.events = db.events.filter(x => x !== e);
        if (action === 'attend') {
            if (e.hostUsername === ME) e.isCancelled = !e.isCancelled;
            else e.going = e.going.includes(ME) ? e.going.filter((u: string) => u !== ME) : [...e.going, ME];
        }
        return ok;
    }
    if (root === 'profiles') {
        if (method === 'put') { Object.assign(find(ME), body); return ok; }
        if (!find(id)) return [404, 'Not found'];
        if (action !== 'activities') return [200, profile(id)];
        const when = q.get('predicate');
        return [200, db.events.filter(x => when === 'hosting' ? x.hostUsername === id
            : x.going.includes(id) && (when === 'past') === (new Date(x.date) < new Date()))];
    }
    if (root === 'follow') {
        if (method === 'get') {
            const followers = q.get('predicate') === 'followers';
            return [200, db.follows.filter(f => f[followers ? 1 : 0] === id).map(f => profile(f[followers ? 0 : 1]))];
        }
        const i = db.follows.findIndex(f => f[0] === ME && f[1] === id);
        if (i < 0) db.follows.push([ME, id]); else db.follows.splice(i, 1);
        return ok;
    }
    if (root === 'photos') {
        const me = find(ME);
        if (!id) {
            const photo = { id: String(Date.now()), url: await toDataUrl(body.get('File')), isMain: !me.photos.length };
            me.photos.push(photo);
            if (photo.isMain) me.image = photo.url;
            return [200, photo];
        }
        if (action === 'setMain') me.photos.forEach((p: any) => { p.isMain = p.id === id; if (p.isMain) me.image = p.url; });
        if (method === 'delete') me.photos = me.photos.filter((p: any) => p.id !== id);
        return ok;
    }
    if (root === 'search') {
        const term = (q.get('query') || '').toLowerCase();
        const has = (...values: string[]) => values.some(v => v.toLowerCase().includes(term));
        return [200, {
            eventResults: db.events.filter(e => has(e.title, e.description, e.category, e.city)),
            userResults: db.users.filter(u => has(u.username, u.displayName)).map(u => ({ id: u.username, username: u.username })),
        }];
    }
    return [404, 'Not found'];
}

async function adapter(config: AxiosRequestConfig): Promise<any> {
    const [path, query] = config.url!.replace(/^\//, '').split('?');
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    const params = config.params instanceof URLSearchParams ? config.params : new URLSearchParams(query);
    const [status, data, headers = {}] = await route(config.method!, path, params, body);
    save();
    // Copy so MobX changes in the UI never alter the demo data directly
    const response = { data: JSON.parse(JSON.stringify(data)), status, statusText: '', headers, config };
    if (status >= 400) throw Object.assign(new Error('Demo request failed'), { response, config });
    return response;
}

if (isDemo) axios.defaults.adapter = adapter;
