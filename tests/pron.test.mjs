// 點喇叭聽發音的純函式：runtime/pron.js segments／pick／audioUrl。fixture 是 MW API 的真實回應形狀（不連網）。用法：node tests/pron.test.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const P = require('../runtime/pron.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('PASS', name); };
const seg = (en) => P.segments(en).map(s => s.words.length > 1 ? s.term : [s.term]);
const terms = (en) => P.segments(en).map(s => s.term);

t('segments：片語整個一段、括號／and 拆開', () => {
  assert.deepEqual(seg('Latissimus dorsi'), ['latissimus dorsi']);
  assert.deepEqual(P.segments('Latissimus dorsi')[0].words, ['latissimus', 'dorsi']);
  assert.deepEqual(seg('Serratus dorsalis (cranialis and caudalis)'), ['serratus dorsalis', ['cranialis'], ['caudalis']]);
  assert.deepEqual(seg('Tendon, aponeurosis and ligament'), [['tendon'], ['aponeurosis'], ['ligament']]);
  assert.deepEqual(seg('Thoracolumbar fascia (lumbodorsal fascia)'), ['thoracolumbar fascia', 'lumbodorsal fascia']);
});
t('segments：et／or／斜線／加號，停用字、短字、數字、全大寫縮寫拿掉，連字號保留，去重', () => {
  assert.deepEqual(terms('Longissimus (capitis, cervicis, thoracis et lumborum)'), ['longissimus', 'capitis', 'cervicis', 'thoracis', 'lumborum']);
  assert.deepEqual(terms('Facial nerve (CN VII)'), ['facial nerve']);
  assert.deepEqual(terms('Cerebrospinal fluid (CSF)'), ['cerebrospinal fluid']);
  assert.deepEqual(terms('Muscles of the thoracic limb'), ['muscles thoracic limb']);
  assert.deepEqual(terms('Nerve C6 / T1 + plexus or ramus'), ['nerve', 'plexus', 'ramus']);
  assert.deepEqual(terms('Sterno-occipitalis'), ['sterno-occipitalis']);
  assert.deepEqual(terms('Fascia (fascia)'), ['fascia']);
  assert.deepEqual(terms(''), []);
});
t('segments：總共最多 8 個字', () => {
  const s = P.segments('alpha, beta, gamma, delta, epsilon, zeta, theta, iota, kappa, lambda');
  assert.equal(s.reduce((a, x) => a + x.words.length, 0), 8);
  const s2 = P.segments('alpha beta gamma delta epsilon (zeta theta iota kappa)');
  assert.equal(s2.reduce((a, x) => a + x.words.length, 0), 8);
  assert.deepEqual(s2[1].words, ['zeta', 'theta', 'iota']);
});

const F = {
  trapezius: [{ meta: { id: 'trapezius', stems: ['trapezii', 'trapezius', 'trapeziuses'] }, hwi: { hw: 'tra*pe*zi*us', prs: [{ mw: 'trə-ˈpē-zē-əs, tra-', sound: { audio: 'trapez05' } }] } }],
  latdorsi: [{ meta: { id: 'latissimus dorsi', stems: ['latissimi dorsi', 'latissimus dorsi'] }, hwi: { hw: 'la*tis*si*mus dor*si', prs: [{ mw: 'lə-ˈtis-ə-məs-ˈdȯr-ˌsī', sound: { audio: 'latis02m' } }] }, ins: [{ if: 'la*tis*si*mi dorsi', prs: [{ mw: '-ˌmī-', sound: { audio: 'latis01m' } }] }] }],
  omo: ['transversalis', 'intertransversarii', 'costotransversectomies', 'transversum'],
  brachio: [{ meta: { id: 'brachiocephalicus', stems: ['brachiocephalicus'] }, hwi: { hw: 'brachiocephalicus' } }, { meta: { id: 'truncus brachiocephalicus', stems: ['truncus brachiocephalicus'] }, hwi: { hw: 'truncus bra*chio*ce*phal*i*cus', prs: [{ mw: '-ˌbrā-kē-(ˌ)ō-se-ˈfal-i-kəs', sound: { audio: 'trunc04m' } }] } }],
  bulbi: [{ meta: { id: 'bulbi', stems: ['bulbi'] }, hwi: { hw: 'bulbi' } }, { meta: { id: 'bulbus', stems: ['bulbi', 'bulbus'] }, hwi: { hw: 'bul*bus', prs: [{ mw: 'ˈbəl-bəs', sound: { audio: 'bulbu01m' } }] }, ins: [{ if: 'bul*bi', prs: [{ mw: '-ˌbī, -ˌbē', sound: { audio: 'bulbi01m' } }] }] }],
  ligaments: [{ meta: { id: 'ligament', stems: ['ligament', 'ligamentous', 'ligaments'] }, hwi: { hw: 'lig*a*ment', prs: [{ mw: 'ˈlig-ə-mənt', sound: { audio: 'ligame01' } }] } }, { meta: { id: 'alar ligament', stems: ['alar ligament', 'alar ligaments'] }, hwi: { hw: 'alar ligament' } }],
  dorsi: [{ meta: { id: 'dorsi', stems: ['dorsi'] }, hwi: { hw: 'dorsi' } }, { meta: { id: 'latissimus dorsi', stems: ['latissimi dorsi', 'latissimus dorsi'] }, hwi: { hw: 'la*tis*si*mus dor*si', prs: [{ mw: 'x', sound: { audio: 'latis02m' } }] } }],
  intersection: [{ meta: { id: 'intersection', stems: ['intersection', 'intersections'] }, hwi: { hw: 'in*ter*sec*tion', prs: [{ mw: 'ˌin-tər-ˈsek-shən', sound: { audio: 'inters04', ref: 'c', stat: '1' } }] } }],
};
const au = (j, term) => (P.pick(j, term) || {}).audio || null;

t('pick：詞條本身的發音', () => {
  assert.deepEqual(P.pick(F.trapezius, 'trapezius'), { audio: 'trapez05', mw: 'trə-ˈpē-zē-əs, tra-' });
  assert.equal(au(F.trapezius, 'Trapezius'), 'trapez05', '大小寫不拘');
  assert.equal(au(F.latdorsi, 'latissimus dorsi'), 'latis02m');
  assert.equal(au(F.intersection, 'intersection'), 'inters04', 'collegiate 也一樣');
  assert.equal(au(F.ligaments, 'ligaments'), 'ligame01', 'stems 對得上、沒有自己的變化形發音：用詞條的');
});
t('pick：變化形有自己的發音時用它', () => {
  assert.deepEqual(P.pick(F.bulbi, 'bulbi'), { audio: 'bulbi01m', mw: '-ˌbī, -ˌbē' });
  assert.equal(au(F.latdorsi, 'latissimi dorsi'), 'latis01m');
  const v = [{ meta: { id: 'humerus', stems: ['humeri', 'humerus'] }, hwi: { hw: 'hu*mer*us', prs: [{ sound: { audio: 'humer01' } }] }, vrs: [{ va: 'hu*meri', prs: [{ mw: 'y', sound: { audio: 'humer02' } }] }] }];
  assert.equal(au(v, 'humeri'), 'humer02', 'vrs 變體');
  assert.deepEqual(P.pick(v, 'humerus'), { audio: 'humer01' }, '沒有 mw 時只回 audio');
});
t('pick：拼字建議、空陣列、別的條目的發音都不算', () => {
  assert.equal(P.pick(F.omo, 'omotransversarius'), null);
  assert.equal(P.pick([], 'x'), null);
  assert.equal(P.pick(null, 'x'), null);
  assert.equal(P.pick(F.brachio, 'brachiocephalicus'), null, '不能拿 truncus brachiocephalicus 的');
  assert.equal(P.pick(F.dorsi, 'dorsi'), null, '不能拿 latissimus dorsi 的');
  assert.equal(P.pick(F.trapezius, 'trapezoid'), null);
});
t('pick：同形異義 id（rectus:1）去掉 :N 後比對', () => {
  const j = [{ meta: { id: 'rectus:1', stems: [] }, hwi: { hw: 'rec*tus', prs: [{ mw: 'ˈrek-təs', sound: { audio: 'rectus01' } }] } }];
  assert.equal(au(j, 'rectus'), 'rectus01');
  const j2 = [{ meta: { id: 'rectus:1', stems: ['rectus'] }, hwi: { hw: 'rectus' } }, { meta: { id: 'rectus:2', stems: ['rectus'] }, hwi: { hw: 'rec*tus', prs: [{ sound: { audio: 'rectus02' } }] } }];
  assert.equal(au(j2, 'rectus'), 'rectus02', '第一個同形條目沒有發音：往下找下一個對得上的');
});
t('audioUrl：子目錄規則', () => {
  const base = 'https://media.merriam-webster.com/audio/prons/en/us/mp3/';
  assert.equal(P.audioUrl('trapez05'), base + 't/trapez05.mp3');
  assert.equal(P.audioUrl('bixabc01'), base + 'bix/bixabc01.mp3');
  assert.equal(P.audioUrl('gganat01'), base + 'gg/gganat01.mp3');
  assert.equal(P.audioUrl('3d000001'), base + 'number/3d000001.mp3');
  assert.equal(P.audioUrl('_alpha01'), base + 'number/_alpha01.mp3');
});
console.log(n + ' passed');
