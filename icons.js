'use strict';

/** 图标全部来自本地常量。知识图解使用与课程状态同步的真实数据，装饰图不参与判题。 */
const SYMBOLS = {
    arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    back: '<path d="m15 5-7 7 7 7"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    spark: '<path d="M10 4C9 10 8 11 2 13c6 1 7 3 8 9 2-6 3-8 9-9-6-2-7-3-9-9Z" fill="currentColor"/>'
        + '<path d="M19 2v6m-3-3h6" stroke="#eaa029"/>',
    flag: '<path d="M5 21V4m0 1c5-6 9 3 15-1v10c-6 4-10-5-15 1Z" fill="#ffbd56" stroke="#764b22"/>',
    list: '<rect x="4" y="4" width="16" height="18" rx="3" fill="#deefe6"/>'
        + '<rect x="9" y="2" width="6" height="4" rx="1" fill="#fff"/><path d="m8 13 3 3 5-6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3" fill="#d8f1e3"/>'
        + '<path d="M7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4"/>',
    lab: '<path d="M8 2h8M9 2v7L3 19q-1 3 3 3h12q4 0 3-3L15 9V2" fill="#e5f5e9"/>'
        + '<path d="M7 13q3-2 5 0t5 0"/><circle cx="10" cy="17" r=".7" fill="#16774e"/>',
    book: '<path d="M12 6C7 3 5 3 2 4v15c3-1 6-1 10 1 4-2 7-2 10-1V4c-3-1-6-1-10 2Zm0 0v14"/>',
    bolt: '<path d="m14 2-11 12h8l-1 8 11-13h-8Z" fill="#f8a335" stroke="#f8a335"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16H3V3h13v1"/>',
    reset: '<path d="M5 10a8 8 0 1 1 1 7M5 4v6h6"/>',
    map: '<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16m6-14v16"/>'
};

/** 首页的任务和头像采用双色描边，与步道插画保持一致。 */
const BADGES = {
    fox: `<circle cx="24" cy="24" r="24" fill="#ffe6bc"/>
        <path d="M7 23 6 7l13 7q5-2 10 0L42 7l-1 16 3 6q-3 9-20 13Q8 39 4 29Z" fill="#ef8737"/>
        <path d="m10 12 1 9 5-5m22-4-1 9-5-5" fill="#874429"/>
        <path d="M5 28q12-5 19 6 7-11 19-6-3 10-19 14Q8 38 5 28Z" fill="#fffcf1"/>
        <path d="M21 32q3-2 6 0l-3 4Z" fill="#493325"/>
        <g fill="#402d24"><ellipse cx="16" cy="25" rx="1.7" ry="2.4"/><ellipse cx="32" cy="25" rx="1.7" ry="2.4"/></g>`,
    study: `<g stroke="#286b54" stroke-width="2.2" stroke-linejoin="round">
        <path d="M5 12q10-3 19 4 9-7 19-4v26q-10-2-19 3-8-5-19-3Z" fill="#84d8ac"/>
        <path d="M9 7q10 0 15 6 5-6 15-6v26q-10 0-15 5-5-5-15-5Z" fill="#fffef3"/>
        <path d="M24 13v25m-11-23 7 2m-7 4 7 2m9-5 6-3m-6 9 6-3" fill="none"/></g>`,
    case: `<g stroke="#906023" stroke-width="2.2" stroke-linejoin="round">
        <rect x="8" y="7" width="28" height="35" rx="4" fill="#ffdd80"/>
        <rect x="12" y="11" width="20" height="27" rx="1" fill="#fffdf3"/>
        <rect x="16" y="4" width="12" height="8" rx="2" fill="#ffbd53"/>
        <path d="M16 19h10m-10 6h6"/><path d="m23 36 2-7 14-15 5 5-14 15Z" fill="#ffbd53"/>
        <path d="m25 29 5 5m6-17 5 5"/></g>`,
    review: `<g stroke="#615398" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">
        <rect x="7" y="7" width="29" height="35" rx="4" fill="#cfc4ff"/>
        <path d="M13 7v34m15-34v12l-4-3-4 3V7" fill="#fff"/>
        <circle cx="32" cy="32" r="10" fill="#fff"/>
        <path d="m28 28 8 8m0-8-8 8"/></g>`
};

/** 四种实验用图形预告操作对象，SVG 均不载入外部资源。 */
const LAB_ART = {
    schedule: `<g stroke="#94512f" stroke-linejoin="round" stroke-width="2.4">
        <rect x="16" y="22" width="88" height="56" rx="7" fill="#fff8ed"/>
        <path d="M28 32v35h64" fill="none"/><path d="M28 36h22v11H28Zm22 11h30v10H50Zm30 10h12v10H80Z"
            fill="#ffaf72"/><circle cx="88" cy="24" r="16" fill="#ffda91"/>
        <path d="M88 13v12l7 3" fill="none" stroke-linecap="round"/></g>`,
    deadlock: `<g stroke="#576e99" stroke-linecap="round" stroke-width="2.5" stroke-linejoin="round">
        <path d="M20 48Q34 5 80 19l-4-10m4 10-11 6M97 46Q82 88 36 76l7 10m-7-10 10-6" fill="none"/>
        <rect x="38" y="39" width="46" height="28" rx="7" fill="#fff"/>
        <path d="M48 39v-6a13 13 0 0 1 26 0v6" fill="none"/>
        <circle cx="61" cy="50" r="4" fill="#a9c6f7"/><path d="M61 54v6"/></g>`,
    knapsack: `<g stroke="#66773b" stroke-width="2.5" stroke-linejoin="round">
        <path d="M48 22V11h23v11" fill="none"/><rect x="25" y="18" width="70" height="65" rx="16" fill="#bfd790"/>
        <path d="M26 30q34 18 68 0v14q-34 13-68 0Z" fill="#eaf7c5"/>
        <rect x="36" y="56" width="48" height="18" rx="3" fill="#fbfff0"/>
        <path d="M52 56v18m16 0V56M36 65h48M54 37h12v13H54Z" fill="#ffd686"/></g>`,
    strategy: `<g stroke="#397975" stroke-width="2.5" stroke-linejoin="round" fill="#a6ddd3">
        <path d="M60 35v14H19v14m41-14v14m0-14h41v14" fill="none"/>
        <rect x="39" y="11" width="42" height="24" rx="5" fill="#fff"/>
        <rect x="5" y="62" width="28" height="20" rx="4"/><rect x="46" y="62" width="28" height="20" rx="4"
            fill="#ffcf70"/><rect x="87" y="62" width="28" height="20" rx="4"/>
        <path d="M49 23h22m-16 48 5 5 7-9" fill="none"/></g>`,
    bits: `<g transform="rotate(-9 60 48)" stroke="#327d62" stroke-width="2.5">
        <rect x="12" y="25" width="96" height="56" rx="10" fill="#82cba6"/>
        <rect x="12" y="19" width="96" height="56" rx="10" fill="#f7fff6"/>
        <path d="M20 35h80"/><circle cx="23" cy="27" r="2" fill="#f3ba48"/>
        <path d="M31 27h4m5 0h4M25 46v16m-4-13 4-3m41 1v15m-4-13 4-3m19 0v16m-4-13 4-3"
            stroke-width="4" stroke-linecap="round"/>
        <rect x="38" y="46" width="12" height="17" rx="6" fill="#ffcb6a" stroke-width="3"/></g>`,
    stack: `<g stroke="#4671a4" stroke-linejoin="round" stroke-width="2.4">
        ${['#9fc7f3', '#fcf6dc', '#aacff7'].map((fill, index) => `<g transform="translate(0,${index * -18})">
        <path d="m19 63 42-13 41 13v11L61 88 19 74Z" fill="${fill}"/>
        <path d="m19 63 42 14 41-14m-41 14v11" fill="none"/></g>`).join('')}
        <path d="M94 8v19m-7-8 7 8 7-8" stroke-linecap="round" stroke-width="3" fill="none"/></g>`,
    tree: `<g stroke="#98642d" stroke-width="2.5" stroke-linejoin="round">
        <path d="M60 23 29 51v20m31-48 31 26-19 26m19-26 16 26" fill="none"/>
        <circle cx="60" cy="20" r="13" fill="#ffbf52"/><circle cx="29" cy="49" r="11" fill="#fffdf4"/>
        <circle cx="91" cy="49" r="11" fill="#fffdf4"/><circle cx="29" cy="78" r="9" fill="#ffcf79"/>
        <circle cx="72" cy="78" r="9" fill="#ffce79"/><circle cx="107" cy="78" r="9" fill="#ffce79"/></g>`,
    keys: `<g stroke="#6d5e9d" stroke-width="2.6" stroke-linejoin="round">
        <path d="M20 26v46a32 11 0 0 0 64 0V26" fill="#cbc1f7"/>
        <ellipse cx="52" cy="26" rx="32" ry="11" fill="#ede9ff"/>
        <path d="M20 40a32 11 0 0 0 64 0M20 55a32 11 0 0 0 64 0" fill="none"/>
        <path d="M84 64a16 16 0 1 1 8 8L79 85H66V73Z" fill="#ffcf75"/>
        <circle cx="99" cy="53" r="4" fill="white"/></g>`
};

/** 根据图形所在坐标系设置统一的无障碍属性，按钮名称由可见文字或 aria-label 给出。 */
function icon(name, size = 20) {
    if (BADGES[name] || LAB_ART[name]) {
        const view = BADGES[name] ? '48 48' : '120 96';
        return `<svg aria-hidden="true" viewBox="0 0 ${view}" width="${size}">${BADGES[name] || LAB_ART[name]}</svg>`;
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"
        fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round">
        ${SYMBOLS[name]}</svg>`;
}
