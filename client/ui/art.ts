/** Flat poster pictures, drawn as SVG. All original. */
import { INK } from '../../shared/palette.ts';
import { POSTERS, type PosterArt, type PosterMotif } from '../../shared/posters.ts';
import type { MapSummary } from '../../shared/types.ts';
import { h, svg } from './dom.ts';
import { hash } from './format.ts';

type Draw = (m: string, a: string, p: string) => string;

/** Each fills a 200 x 200 box. m = main ink, a = accent, p = paper. */
const MOTIFS: Record<PosterMotif, Draw> = {
  chair: (m, a, p) => `<path fill="${m}" d="M52 8h84l8 100h22l8 22h-12l10 70h-20l-12-70H68l-8 70H40l10-74z"/>
    <path fill="${p}" d="M70 26h50l2 16H69zM68 56h56l3 34H66z"/>
    <path fill="${a}" d="M50 108h116l8 22H48z"/><circle cx="84" cy="73" r="9" fill="${a}"/><circle cx="109" cy="73" r="9" fill="${a}"/>
    <circle cx="87" cy="73" r="4" fill="${p}"/><circle cx="112" cy="73" r="4" fill="${p}"/>`,
  eye: (m, a, p) => `<path fill="${m}" d="M4 100 60 48h80l56 52-56 52H60z"/><circle cx="100" cy="100" r="42" fill="${a}"/>
    <circle cx="100" cy="100" r="20" fill="${p}"/><path fill="${m}" d="M30 40 14 18l12-8 18 22zM94 32V6h12v26zM156 32l18-22 12 8-16 22z"/>`,
  lamp: (m, a, p) => `<path fill="${m}" d="M64 10h72l34 84H30z"/><path fill="${m}" d="M92 94h16v86H92zM58 180h84v16H58z"/>
    <path fill="${a}" d="M30 94h140v12H30z"/><path fill="${p}" d="M72 48h20v20H72zM108 48h20v20h-20z"/><path fill="${m}" d="M80 54h8v8h-8zM116 54h8v8h-8z"/>`,
  megaphone: (m, a) => `<path fill="${m}" d="M20 78h44l82-52v132l-82-48H20z"/><path fill="${a}" d="M146 16h14v152h-14zM42 110h30l14 66H56z"/>
    <path fill="${m}" d="M172 58l22-14v18l-22 12zM172 86h24v14h-24zM172 112l22 12v18l-22-14z"/>`,
  turnip: (m, a, p) => `<path fill="${a}" d="M94 66 60 6l36 22 6-26 10 28 36-20-34 56z"/><path fill="${m}" d="M56 60h88l36 44-28 48-36 14-14 34-14-34-38-14-28-48z"/>
    <path fill="${p}" d="M44 116h60v8H44zM88 134h52v8H88z"/>`,
  fist_spoon: (m, a) => `<path fill="${a}" d="M80 4h40l12 24-12 40h-12v128H92V68H80L68 28z"/><path fill="${m}" d="M56 96h84l14 14v46l-22 22v22H70v-22l-26-26v-34z"/>
    <path fill="${a}" d="M66 116h74v6H66zM66 134h74v6H66z"/>`,
  teapot: (m, a, p) => `<path fill="${m}" d="M62 66h84l24 34 26-20-4 22-28 52-22 22H66l-22-22-26-6-14-20V92l16-16h34zM44 92H26l-6 8v20l6 10 14 4z"/>
    <path fill="${a}" d="M66 50h76l6 16H60zM94 32h20v18H94z"/><path fill="${p}" d="M82 104h16v16H82zM114 104h16v16h-16z"/>`,
  rays_crate: (m, a, p) => `<path fill="${a}" d="M96 48 88 4h24l-8 44zM40 62 12 30l18-14 26 36zM160 62l28-32-18-14-26 36z"/>
    <path fill="${m}" d="M34 66h132v128H34z"/><path fill="${p}" d="M48 80h104v12H48zM48 168h104v12H48z"/><path fill="${a}" d="M48 102h104v56H48z"/>
    <path fill="${p}" d="M72 118h18v20H72zM110 118h18v20h-18z"/><path fill="${a}" d="M80 126h8v10h-8zM118 126h8v10h-8z"/>`,
  sofa: (m, a, p) => `<path fill="${m}" d="M34 50h132l12 12v40h18v66h-16v18h-20v-18H40v18H20v-18H4v-66h18V62z"/><path fill="${a}" d="M40 104h58v32H40zM102 104h58v32h-58z"/>
    <path fill="${p}" d="M70 72h14v14H70zM116 72h14v14h-14z"/>`,
  plant: (m, a, p) => `<path fill="${m}" d="M94 130 30 104 14 60l48 18L40 14l48 32L100 0l12 46 48-32-22 64 48-18-16 44-64 26z"/><path fill="${a}" d="M52 126h96l-12 72H64z"/>
    <path fill="${p}" d="M80 74h14v16H80zM108 74h14v16h-14z"/><path fill="${a}" d="M86 80h7v8h-7zM114 80h7v8h-7z"/>`,
};

export function motif(art: PosterArt): SVGSVGElement {
  return svg(`<svg viewBox="0 0 200 200" aria-hidden="true">${MOTIFS[art.motif](INK[art.main], INK[art.accent], INK[art.paper])}</svg>`);
}

/** A whole joke poster, sized by its container. */
export function poster(index: number): HTMLElement {
  const art = POSTERS[index % POSTERS.length]!;
  const dark = ['red', 'navy', 'orange'].includes(art.paper);
  const el = h('figure', { class: 'poster' },
    h('strong', {}, art.headline), motif(art), h('figcaption', {}, art.footer));
  el.style.background = INK[art.paper];
  el.style.color = dark ? INK.cream : INK[art.main === 'cream' ? 'charcoal' : art.main];
  return el;
}

const scene = (body: string) => svg(`<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${body}</svg>`);

const SCENES: Record<string, string> = {
  print_works: `<path fill="${INK.mustard}" d="M0 0h320v180H0z"/><path fill="${INK.navy}" d="M0 60h40V24h28v36h24V10h28v50h200v120H0z"/>
    <path fill="${INK.teal}" d="M140 74h30v26h-30zM184 74h30v26h-30zM228 74h30v26h-30zM272 74h30v26h-30z"/>
    <circle cx="92" cy="126" r="34" fill="${INK.red}"/><circle cx="172" cy="138" r="28" fill="${INK.red}"/><circle cx="92" cy="126" r="9" fill="${INK.cream}"/><circle cx="172" cy="138" r="8" fill="${INK.cream}"/>
    <path fill="${INK.cream}" d="m0 158 92-66 80 18 148 34v14L172 124 92 106 0 172z"/>`,
  town: `<path fill="${INK.sky}" d="M0 0h320v180H0z"/><path fill="${INK.red}" d="M0 76l36-26 36 26v74H0zM232 66l44-30 44 30v84h-88z"/><path fill="${INK.mustard}" d="M72 88h56v62H72zM186 84h46v66h-46z"/>
    <path fill="${INK.navy}" d="M130 46l28-36 28 36v104h-56z"/><circle cx="158" cy="68" r="17" fill="${INK.cream}"/><path fill="${INK.navy}" d="M156 56h4v12h8v4h-12z"/>
    <path fill="${INK.cream}" d="M14 88h16v20H14zM42 88h16v20H42zM84 100h12v18H84zM104 100h12v18h-12zM196 98h10v18h-10zM214 98h10v18h-10zM248 82h16v22h-16zM286 82h16v22h-16zM0 150h320v30H0z"/><path fill="${INK.tan}" d="M100 160h120l30 20H70z"/>`,
  harvest: `<path fill="${INK.cream}" d="M0 0h320v180H0z"/><circle cx="66" cy="50" r="28" fill="${INK.orange}"/><path fill="${INK.green}" d="M0 90l90-22 110 16 120-24v120H0z"/>
    <path fill="${INK.olive}" d="M0 180 130 86h16L70 180zM130 180l32-94h16l26 94zM250 180l-56-94h16l110 78v16z"/>
    <path fill="${INK.darkRed}" d="M226 92V54l26-22 26 22v38z"/><path fill="${INK.cream}" d="M244 66h16v26h-16z"/>
    <path fill="${INK.cream}" d="M108 112h44l16 20-12 24-18 8-8 14-8-14-18-8-12-24z"/><path fill="${INK.green}" d="M126 112 112 82l16 12 4-14 6 14 16-10-14 28z"/>`,
  metro: `<path fill="${INK.navy}" d="M0 0h320v180H0z"/><path fill="${INK.teal}" d="M30 180V70l60-50h140l60 50v110z"/><path fill="${INK.black}" d="M70 180V84l40-36h100l40 36v96z"/>
    <path fill="${INK.red}" d="M100 160V80l18-16h84l18 16v80z"/><path fill="${INK.cream}" d="M112 84h42v34h-42zM166 84h42v34h-42zM140 68h40v8h-40z"/><circle cx="122" cy="140" r="8" fill="${INK.mustard}"/><circle cx="198" cy="140" r="8" fill="${INK.mustard}"/>
    <path fill="${INK.mustard}" d="M0 164h70v5H0zM250 164h70v5h-70z"/>`,
  museum: `<path fill="${INK.cream}" d="M0 0h320v180H0z"/><path fill="${INK.sky}" d="M104 0h112l-14 20h-84z"/><path fill="${INK.darkRed}" d="M0 34h320v8H0z"/>
    <path fill="${INK.teal}" d="M0 136h320v44H0z"/><path fill="${INK.cream}" d="M40 136h40l-18 18H16zM120 136h40v18h-52zM200 136h40l20 18h-52zM280 136h40v18h-14zM62 154h46l-14 26H36zM160 154h48l12 26h-60zM260 154h46l14 9v17h-36z"/>
    <path fill="${INK.red}" d="M22 42h26v94H22zM76 42h20v94H76zM224 42h20v94h-20zM272 42h26v94h-26z"/><path fill="${INK.darkRed}" d="M16 42h38v8H16zM16 130h38v8H16zM72 42h28v7H72zM72 130h28v7H72zM220 42h28v7h-28zM220 130h28v7h-28zM266 42h38v8h-38zM266 130h38v8h-38z"/>
    <ellipse cx="160" cy="154" rx="58" ry="10" fill="${INK.charcoal}"/><path fill="${INK.paper}" d="M118 122h84v30h-84z"/><path fill="${INK.brown}" d="M112 118h96v7h-96z"/>
    <path fill="none" stroke="${INK.mustard}" stroke-width="8" d="M126 74c-26-8-30 28-2 28"/><path fill="${INK.mustard}" d="M190 98c14-2 12-30 26-36l6 6c-10 8-8 36-28 42z"/>
    <ellipse cx="160" cy="88" rx="38" ry="29" fill="${INK.mustard}"/><path fill="${INK.mustard}" d="M142 112h36v7h-36z"/><path fill="${INK.red}" d="M138 65c4-13 40-13 44 0z"/><circle cx="160" cy="52" r="5" fill="${INK.mustard}"/>`,
  showroom: `<path fill="${INK.cream}" d="M0 0h320v180H0z"/><path fill="${INK.teal}" d="M0 0h96v128H0z"/><path fill="${INK.orange}" d="M224 0h96v128h-96z"/><path fill="${INK.tan}" d="M0 128h320v52H0z"/>
    <path fill="${INK.navy}" d="M20 96h56v16H20zM24 80h48v18H24zM22 112h6v16h-6zM68 112h6v16h-6z"/><path fill="${INK.brown}" d="M272 76h5v44h-5zM262 120h25v8h-25z"/><path fill="${INK.mustard}" d="m262 50h25l10 28h-45z"/>
    <path fill="${INK.navy}" d="M88 152v12a72 14 0 0 0 144 0v-12z"/><ellipse cx="160" cy="152" rx="72" ry="14" fill="${INK.red}"/><ellipse cx="160" cy="146" rx="60" ry="11" fill="${INK.mustard}"/>
    <path fill="${INK.brown}" d="M122 14h10v132h-10zM188 14h10v132h-10zM132 20h56v13h-56zM132 44h56v11h-56z"/><path fill="${INK.darkBrown}" d="M114 92h10v60h-10zM196 92h10v60h-10zM114 92h92v10h-92z"/><path fill="${INK.red}" d="M124 74h72l12 18h-96z"/>`,
  harbour: `<path fill="${INK.sky}" d="M0 0h320v180H0z"/><path fill="${INK.cream}" d="M92 34 320 0v66zM92 34 0 14v36z"/><path fill="${INK.teal}" d="M0 118h320v62H0z"/>
    <path fill="${INK.tan}" d="M44 118h96l16 26H28z"/><path fill="${INK.cream}" d="M76 46h32l12 78H64z"/><path fill="${INK.red}" d="M74 60h36l2 16H72zM69 92h46l2 16H67z"/><path fill="${INK.navy}" d="M70 40h44v7H70zM84 118v-12h16v18H84z"/><path fill="${INK.mustard}" d="M80 24h24v16H80z"/><path fill="${INK.red}" d="M76 24c2-14 30-14 32 0z"/>
    <path fill="${INK.navy}" d="M196 60h6v62h-6zM240 40h7v82h-7zM240 40h66v6h-66zM296 46h3v22h-3z"/><path fill="${INK.orange}" d="M284 68h27v18h-27z"/><path fill="${INK.mustard}" d="M202 64l30 50h-30z"/>
    <path fill="${INK.cream}" d="M212 98h34v26h-34z"/><path fill="${INK.navy}" d="M218 104h9v9h-9zM232 104h9v9h-9z"/><path fill="${INK.red}" d="M160 122h142l-20 34H184z"/><path fill="${INK.cream}" d="M160 122h142l-3 6H164z"/>
    <path fill="${INK.navy}" d="M0 156c30-10 50 8 80 0s50-8 80 0 50 8 80 0 50-8 80 0v24H0z"/>`,
  resort: `<path fill="${INK.orange}" d="M0 0h320v180H0z"/><circle cx="84" cy="92" r="42" fill="${INK.red}"/><path fill="${INK.teal}" d="M0 98h320v40H0z"/><path fill="${INK.sky}" d="M52 106h64v4H52zM62 116h44v4H62zM72 126h24v4H72z"/>
    <path fill="${INK.mustard}" d="M0 144c80-16 210-16 320-6v42H0z"/><path fill="none" stroke="${INK.navy}" stroke-width="7" d="m228 74-30 76M228 74l30 76"/>
    <circle cx="228" cy="74" r="50" fill="none" stroke="${INK.navy}" stroke-width="6"/><path stroke="${INK.navy}" stroke-width="3" d="M228 74L274 93M228 74L247 120M228 74L209 120M228 74L182 93M228 74L182 55M228 74L209 28M228 74L247 28M228 74L274 55"/><circle cx="228" cy="74" r="8" fill="${INK.cream}"/><path fill="${INK.red}" d="M267 91h14v11h-14z"/><path fill="${INK.mustard}" d="M240 118h14v11h-14z"/><path fill="${INK.cream}" d="M202 118h14v11h-14z"/><path fill="${INK.teal}" d="M175 91h14v11h-14z"/><path fill="${INK.red}" d="M175 53h14v11h-14z"/><path fill="${INK.mustard}" d="M202 26h14v11h-14z"/><path fill="${INK.cream}" d="M240 26h14v11h-14z"/><path fill="${INK.teal}" d="M267 53h14v11h-14z"/>
    <path fill="${INK.brown}" d="M66 116h5v52h-5z"/><path fill="${INK.cream}" d="M24 126c6-34 82-34 88 0z"/><path fill="${INK.red}" d="M24 126c3-17 19-25 32-26-7 8-10 16-10 26zM68 100c-9 6-10 16-10 26h20c0-10-1-20-10-26zM112 126c-3-17-19-25-32-26 7 8 10 16 10 26z"/>
    <path fill="${INK.navy}" d="M96 158h44l18-16 5 5-20 18v7h-6v-7h-30v7h-6z"/>`,
  spacestation: `<path fill="${INK.black}" d="M0 0h320v180H0z"/><circle cx="262" cy="150" r="96" fill="${INK.teal}"/><path fill="${INK.cream}" d="M182 104c40-18 96-20 138-6v14c-44-12-104-8-146 8zM168 142c52-10 108-8 152 4v10c-50-10-100-10-154-2z"/>
    <path fill="${INK.cream}" d="M24 30h4v4h-4zM66 16h3v3h-3zM118 28h4v4h-4zM286 22h4v4h-4zM214 18h3v3h-3zM40 152h3v3h-3zM104 160h4v4h-4z"/>
    <path fill="${INK.navy}" stroke="${INK.sky}" stroke-width="3" d="M96 22h34v44H96zM96 114h34v44H96zM140 22h34v44h-34zM140 114h34v44h-34z"/>
    <path fill="${INK.steel}" d="M132 60h6v60h-6zM76 82h150v16H76z"/><path fill="${INK.cream}" d="M108 72h56v36h-56zM204 66h54v48h-54z"/><path fill="${INK.green}" d="M26 74c0-10 10-16 28-16s28 6 28 16v32c0 10-10 16-28 16s-28-6-28-16z"/>
    <path fill="${INK.orange}" d="M216 78h30v24h-30z"/><path fill="${INK.navy}" d="M118 82h10v10h-10zM144 82h10v10h-10z"/>`,
  hotel: `<path fill="${INK.mustard}" d="M0 0h320v180H0z"/><path fill="${INK.cream}" d="M0 0h320v30H0z"/><path fill="${INK.tan}" d="M0 148h320v32H0z"/>
    <path fill="${INK.navy}" d="M22 92h26v56H22zM272 92h26v56h-26zM96 30h22v36H96zM202 30h22v36h-22z"/>
    <path fill="${INK.darkBrown}" d="M0 110h110v38H0zM210 110h110v38H210z"/><path fill="${INK.navy}" d="M22 110h26v38H22zM272 110h26v38h-26z"/>
    <path fill="${INK.brown}" d="M0 66h124l18 22h-12L118 74H0zM320 66H196l-18 22h12l12-14h118zM0 44h124v5H0zM196 44h124v5H196z"/>
    <path fill="${INK.brown}" d="M8 49h4v17H8zM24 49h4v17h-4zM40 49h4v17h-4zM56 49h4v17h-4zM72 49h4v17h-4zM88 49h4v17h-4zM104 49h4v17h-4zM118 44h6v22h-6zM196 44h6v22h-6zM212 49h4v17h-4zM228 49h4v17h-4zM244 49h4v17h-4zM260 49h4v17h-4zM276 49h4v17h-4zM292 49h4v17h-4zM308 49h4v17h-4z"/>
    <path fill="${INK.cream}" d="M58 74h18v74H58zM244 74h18v74h-18z"/><path fill="${INK.darkBrown}" d="M54 140h26v8H54zM240 140h26v8h-26zM54 74h26v6H54zM240 74h26v6h-26z"/>
    <path fill="${INK.darkBrown}" d="M138 84h44l30 68h-104z"/><path fill="${INK.darkRed}" d="M146 84h28l24 68h-76z"/>
    <path fill="none" stroke="${INK.red}" stroke-width="3" d="M144 94h32M141 105h38M137 117h46M133 130h54M128 144h64"/>
    <path fill="${INK.brown}" d="M159 0h2v16h-2z"/><path fill="${INK.brown}" d="M136 22c0-10 48-10 48 0l-8 8h-32z"/><circle cx="160" cy="34" r="5" fill="${INK.orange}"/>
    <path fill="${INK.red}" d="M258 150c0-12 34-12 34 0v8h8v18h-50v-18h8z"/><path fill="${INK.darkRed}" d="M254 172h6v8h-6zM290 172h6v8h-6z"/>
    <path fill="${INK.teal}" d="M30 152h30l4 20H26z"/><path fill="${INK.green}" d="M45 152c-14-12-12-30 0-36 12 6 14 24 0 36z"/>`,
  salvage: `<path fill="${INK.cream}" d="M0 0h320v180H0z"/><path fill="${INK.tan}" d="M0 0h320v40H0z"/><circle cx="262" cy="46" r="20" fill="${INK.mustard}"/>
    <path fill="${INK.steel}" d="M0 118c40-16 70-10 110-4s90-14 210-2v26H0z"/><path fill="${INK.teal}" d="M0 132h70v48H0z"/><path fill="${INK.brown}" d="M70 138h250v42H52z"/>
    <path fill="${INK.navy}" d="M36 84h92l-6 26 7 12-5 28H66c-16 0-26-34-30-66zM160 84l118-14c-4 34-22 66-44 80h-74l6-18-7-14 6-16z"/>
    <path fill="${INK.darkRed}" d="M47 120h80l-3 30H66c-8 0-14-14-19-30zM162 120h103c-9 14-19 24-31 30h-74l6-18z"/>
    <path fill="${INK.cream}" d="M56 58h50v26H56zM62 40h36v18H62z"/><path fill="${INK.darkBrown}" d="M66 46h6v7h-6zM77 46h6v7h-6zM88 46h6v7h-6zM62 66h6v8h-6zM75 66h6v8h-6zM88 66h6v8h-6z"/>
    <path fill="${INK.red}" d="M42 48h11v36H42z"/><path fill="${INK.navy}" d="M42 48h11v7H42z"/>
    <path fill="${INK.orange}" d="M110 16h96v10h-96zM118 26h7v124h-7zM190 26h7v124h-7z"/><path fill="none" stroke="${INK.darkBrown}" stroke-width="2" d="M150 26v30M150 56l-9 12M150 56l9 12"/><path fill="${INK.darkRed}" d="M136 68h28v22h-24z"/>
    <path fill="${INK.green}" d="M254 132h58v22h-58z"/><path fill="${INK.red}" d="M262 154h58v22h-58z"/><path fill="none" stroke="${INK.darkBrown}" stroke-width="2" d="M264 134v18M274 134v18M284 134v18M294 134v18M304 134v18M272 156v18M282 156v18M292 156v18M302 156v18M312 156v18"/>`,
  hospital: `<path fill="${INK.navy}" d="M0 0h320v180H0z"/><circle cx="52" cy="38" r="18" fill="${INK.cream}"/><path fill="${INK.teal}" d="M0 96h320v44H0z"/><path fill="${INK.steel}" d="M0 140h320v40H0z"/>
    <path fill="${INK.charcoal}" d="M24 72h56v44H24zM240 72h56v44h-56z"/><path fill="none" stroke="${INK.steel}" stroke-width="3" d="M24 72h56v44H24zM43 72v44M61 72v44M24 94h56M240 72h56v44h-56zM259 72v44M277 72v44M240 94h56"/>
    <path fill="${INK.tan}" d="M118 78 58 180h204L202 78z" opacity=".55"/><path fill="${INK.cream}" d="M157 0h6v34h-6z"/><path fill="${INK.cream}" d="M104 66c4-44 108-44 112 0z"/><path fill="${INK.steel}" d="M100 66h120v8H100z"/>
    <g fill="${INK.mustard}"><circle cx="124" cy="76" r="8"/><circle cx="148" cy="78" r="8"/><circle cx="172" cy="78" r="8"/><circle cx="196" cy="76" r="8"/></g>
    <path fill="${INK.green}" d="M104 116h112v10H104z"/><path fill="${INK.cream}" d="M104 110h30v7h-30z"/><path fill="${INK.charcoal}" d="M104 126h112v5H104zM150 131h20v26h-20zM136 157h48v7h-48z"/>
    <path fill="none" stroke="${INK.cream}" stroke-width="4" d="M246 60v104M234 60h24M232 166h28"/><path fill="${INK.sky}" d="M230 64h10v18h-10z"/>
    <path fill="none" stroke="${INK.charcoal}" stroke-width="4" d="M44 122v22h32M48 144l-6 14M76 144v14"/><circle cx="58" cy="156" r="14" fill="none" stroke="${INK.charcoal}" stroke-width="4"/><circle cx="82" cy="164" r="6" fill="${INK.charcoal}"/><path fill="${INK.darkRed}" d="M46 124h5v18h-5zM48 138h28v6H48z"/>`,
  wildwest: `<path fill="${INK.orange}" d="M0 0h320v180H0z"/><path fill="${INK.mustard}" d="M0 62h320v60H0z"/><circle cx="160" cy="98" r="36" fill="${INK.cream}"/>
    <path fill="${INK.darkRed}" d="M0 112V78l12-34h44l10 34 20 34zM212 112l16-52h12l6 52zM258 112l10-66h46l6 20v46z"/><path fill="${INK.tan}" d="M0 112h320v68H0z"/><path fill="${INK.brown}" d="M126 112h68l66 68H60z" opacity=".35"/>
    <path fill="${INK.red}" d="M0 54h104v98H0z"/><path fill="${INK.cream}" d="M0 46h108v9H0zM0 92h118v5H0zM30 97h5v55h-5zM70 97h5v55h-5zM112 97h5v55h-5z"/><path fill="none" stroke="${INK.cream}" stroke-width="2" d="M0 80h118M10 80v12M22 80v12M34 80v12M46 80v12M58 80v12M70 80v12M82 80v12M94 80v12M106 80v12"/>
    <path fill="${INK.darkBrown}" d="M8 59h88v15H8zM40 106h26v46H40zM8 108h18v22H8zM80 108h18v22H80z"/><path fill="${INK.mustard}" d="M42 118h10v20H42zM54 118h10v20H54zM16 64h72v5H16z"/>
    <path fill="${INK.brown}" d="M220 72h100v80H220z"/><path fill="${INK.darkBrown}" d="M214 66h106v8H214zM250 106h26v46h-26zM290 104h20v22h-20zM226 104h14v22h-14z"/><path fill="${INK.mustard}" d="M236 82h70v12h-70z"/><path fill="${INK.darkBrown}" d="M244 87h54v3h-54z"/>
    <path fill="${INK.tan}" d="M0 150h124v6H0zM208 150h112v6H208z"/>
    <path fill="${INK.brown}" d="M146 138q-8 17 0 34h28q8-17 0-34z"/><path fill="none" stroke="${INK.darkBrown}" stroke-width="3" d="M143 146h34M143 164h34"/>
    <path fill="${INK.darkBrown}" d="M136 137q6 3 13 0l3-13q8-5 16 0l3 13q7 3 13 0-6 8-24 8t-24-8z"/><path fill="${INK.red}" d="M150 132h20l1 4h-22z"/>`,
  castle: `<path fill="${INK.navy}" d="M0 0h320v180H0z"/><circle cx="250" cy="42" r="22" fill="${INK.cream}"/><circle cx="259" cy="36" r="19" fill="${INK.navy}"/>
    <path fill="${INK.steel}" d="M0 78h12V68h14v10h14V68h14v10h14V68h14v10h152V68h14v10h14V68h14v10h14V68h14v10h30v102H0z"/>
    <path fill="${INK.charcoal}" d="M52 44h10V32h14v12h12V32h14v12h12V32h14v12h10v136H52zM182 44h10V32h14v12h12V32h14v12h12V32h14v12h10v136h-86z"/>
    <path fill="${INK.steel}" d="M130 88h12V78h12v10h12V78h12v10h12v92h-60z"/>
    <path fill="${INK.orange}" d="M138 180v-38c0-30 44-30 44 0v38z"/><path fill="${INK.mustard}" d="M146 180v-34c0-20 28-20 28 0v34z"/>
    <path fill="none" stroke="${INK.charcoal}" stroke-width="3" d="M138 134h44M138 146h44M146 120v32M155 118v36M165 118v36M174 120v32"/>
    <path fill="${INK.mustard}" d="M88 76c0-10 12-10 12 0v18H88zM220 76c0-10 12-10 12 0v18h-12zM20 104c0-8 10-8 10 0v14H20zM290 104c0-8 10-8 10 0v14h-10z"/>
    <path fill="${INK.red}" d="M84 108h20v38l-10-8-10 8zM216 108h20v38l-10-8-10 8z"/>
    <path fill="${INK.brown}" d="M118 132h5v20h-5zM197 132h5v20h-5z"/><path fill="${INK.orange}" d="M120 134c-10-8-4-14 0-24 5 10 11 16 0 24zM199 134c-10-8-4-14 0-24 5 10 11 16 0 24z"/>
    <path fill="${INK.tan}" d="M0 168h320v12H0z"/>`,
  nightmarket: `<path fill="${INK.navy}" d="M0 0h320v180H0z"/><path fill="${INK.teal}" d="M118 30h20v80h-20zM146 14h28v96h-28zM182 38h22v72h-22z"/>
    <path fill="${INK.mustard}" d="M123 38h4v5h-4zM130 50h4v5h-4zM123 64h4v5h-4zM152 24h4v5h-4zM163 34h4v5h-4zM152 48h4v5h-4zM163 62h4v5h-4zM188 48h4v5h-4zM195 62h4v5h-4z"/>
    <path fill="${INK.darkBrown}" d="M0 0h84l34 60v70L0 180zM320 0h-84l-34 60v70l118 50z"/><path fill="${INK.brown}" d="M0 180l118-60h84l118 60z"/>
    <path fill="none" stroke="${INK.cream}" stroke-width="1.5" d="M60 12c60 30 140 30 200 0M84 44c40 18 112 18 152 0"/>
    <path fill="${INK.orange}" d="M96 25h12v14H96zM154 32h12v14h-12zM212 25h12v14h-12zM122 54h9v11h-9zM189 54h9v11h-9z"/>
    <path fill="none" stroke="${INK.red}" stroke-width="4" stroke-linecap="round" d="M22 52c2 18 34 18 36 0zM30 44c-4-6 4-8 0-14M42 44c-4-6 4-8 0-14"/>
    <path fill="none" stroke="${INK.mustard}" stroke-width="4" stroke-linecap="round" d="M278 26v40M268 56l10 12 10-12"/>
    <path fill="${INK.cream}" d="M14 98h98l12 18H2z"/><path fill="${INK.red}" d="M14 98h16l-7 18H2zM46 98h17l-3 18H41zM79 98h17l5 18H82z"/><path fill="${INK.cream}" d="M208 98h98l12 18H196z"/><path fill="${INK.green}" d="M208 98h16l-8 18h-20zM240 98h17l-1 18h-19zM273 98h17l9 18h-19z"/>
    <path fill="${INK.darkRed}" d="M10 142h104v28H10z"/><path fill="${INK.green}" d="M206 142h104v28H206z"/><path fill="${INK.tan}" d="M6 136h112v7H6zM202 136h112v7H202z"/><path fill="${INK.steel}" d="M10 116h3v22h-3zM111 116h3v22h-3zM206 116h3v22h-3zM307 116h3v22h-3z"/>
    <circle cx="34" cy="131" r="6" fill="${INK.mustard}"/><circle cx="46" cy="131" r="6" fill="${INK.mustard}"/><circle cx="40" cy="123" r="6" fill="${INK.mustard}"/><path fill="${INK.orange}" d="M76 122h26v14H76zM230 124h22v12h-22zM268 118h20v18h-20z"/>
    <path fill="${INK.orange}" d="M144 152c8-5 26-5 32 0s-26 6-32 0z"/><path fill="none" stroke="${INK.cream}" stroke-width="1" opacity=".6" d="M130 70l-4 16M176 66l-4 16M150 96l-4 16M196 84l-4 16M96 66l-4 16M224 72l-4 16M164 122l-4 16"/>`,
  mall: `<path fill="${INK.tan}" d="M0 0h320v180H0z"/><path fill="${INK.sky}" d="M60 0h200l-40 34H100z"/><path fill="none" stroke="${INK.cream}" stroke-width="3" d="M100 34L60 0M130 34L110 0M160 34V0M190 34L210 0M220 34L260 0M80 17h160"/>
    <path fill="${INK.cream}" d="M0 34h320v44H0z"/><path fill="${INK.navy}" d="M14 42h52v12H14zM254 42h52v12h-52z"/><path fill="${INK.teal}" d="M14 54h52v22H14zM254 54h52v22h-52z"/><path fill="${INK.orange}" d="M84 42h44v12H84zM192 42h44v12h-44z"/><path fill="${INK.brown}" d="M84 54h44v22H84zM192 54h44v22h-44z"/>
    <path fill="${INK.darkRed}" d="M0 78h320v12H0z"/><path fill="none" stroke="${INK.mustard}" stroke-width="2.5" d="M0 64h320M20 64v14M60 64v14M100 64v14M140 64v14M180 64v14M220 64v14M260 64v14M300 64v14"/><path fill="none" stroke="${INK.sky}" stroke-width="2" d="M0 87h320"/>
    <path fill="${INK.navy}" d="M0 96h70v48H0zM250 96h70v48h-70z"/><path fill="none" stroke="${INK.red}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="M35 102l9 14v14H26v-14zM26 124l-7 8M44 124l7 8"/><path fill="none" stroke="${INK.mustard}" stroke-width="4" stroke-linejoin="round" d="M288 102l-12 18h9l-3 16 14-20h-9z"/>
    <path fill="${INK.cream}" d="M0 144h320v36H0z"/><path fill="${INK.steel}" d="M70 90h22l44 60h-26z"/><path fill="${INK.charcoal}" d="M74 90h12l42 60h-14z"/><path fill="${INK.steel}" d="M250 90h-22l-44 60h26z"/><path fill="${INK.brown}" d="M246 90h-12l-42 60h14z"/>
    <path fill="${INK.darkRed}" d="M112 154h96l-8 18h-80z"/><path fill="${INK.teal}" d="M116 150h88v7h-88zM140 130h40v6h-40z"/><path fill="${INK.cream}" d="M155 116h10v34h-10zM136 126h48v5h-48z"/><path fill="none" stroke="${INK.sky}" stroke-width="3" stroke-linecap="round" d="M160 116c-10-14-24-4-26 10M160 116c10-14 24-4 26 10M138 134c-8 0-12 6-12 16M182 134c8 0 12 6 12 16"/>`,
  arcade: `<path fill="${INK.navy}" d="M0 0h320v180H0z"/><path fill="${INK.cream}" d="M22 10h2v2h-2zM64 22h2v2h-2zM100 8h2v2h-2zM214 12h2v2h-2zM262 24h2v2h-2zM300 9h2v2h-2zM286 40h2v2h-2zM40 38h2v2h-2z"/>
    <circle cx="160" cy="30" r="17" fill="${INK.sky}"/><path fill="none" stroke="${INK.red}" stroke-width="3" d="M128 36c8 12 56 6 64-10"/><path fill="none" stroke="${INK.mustard}" stroke-width="2" d="M122 40c10 16 68 8 76-16"/>
    <path fill="${INK.charcoal}" d="M0 58h320v10H0z"/><path fill="none" stroke="${INK.red}" stroke-width="3" d="M0 60h320"/><path fill="none" stroke="${INK.teal}" stroke-width="2" d="M0 67h320"/>
    <path fill="none" stroke="${INK.sky}" stroke-width="1.5" d="M0 48h320M16 48v10M48 48v10M80 48v10M112 48v10M208 48v10M240 48v10M272 48v10M304 48v10"/>
    <path fill="${INK.charcoal}" d="M10 68h10v72H10zM300 68h10v72h-10z"/><path fill="none" stroke="${INK.mustard}" stroke-width="2" d="M10 84h10M10 108h10M300 84h10M300 108h10"/>
    <path fill="none" stroke="${INK.red}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="M52 78c-8-8-18 2-8 10l8 8 8-8c10-8 0-18-8-10z"/><path fill="none" stroke="${INK.mustard}" stroke-width="4" stroke-linejoin="round" d="M268 74l4 9h9l-7 6 3 9-9-5-9 5 3-9-7-6h9z"/>
    <path fill="${INK.teal}" d="M0 140h320v40H0z"/><path fill="${INK.navy}" d="M0 146l110-6h100l110 6v34H0z" opacity=".55"/>
    <path fill="${INK.red}" d="M112 150h16v10h-16zM144 150h16v10h-16zM176 150h16v10h-16zM128 160h16v10h-16zM160 160h16v10h-16zM192 160h16v10h-16z"/><path fill="${INK.mustard}" d="M128 150h16v10h-16zM160 150h16v10h-16zM192 150h16v10h-16zM112 160h16v10h-16zM144 160h16v10h-16zM176 160h16v10h-16z"/>
    <path fill="${INK.steel}" d="M124 60h72v84h-72z"/><path fill="${INK.charcoal}" d="M118 96h84v8h-84zM130 66h60v28h-60z"/><path fill="${INK.sky}" d="M134 70h52v20h-52z"/><path fill="${INK.mustard}" d="M146 76h6v6h-6zM158 74h6v6h-6zM170 78h6v6h-6z"/><path fill="${INK.red}" d="M120 46h80v14h-80z"/><path fill="${INK.cream}" d="M130 51h60v4h-60z"/>
    <circle cx="142" cy="92" r="5" fill="${INK.red}"/><path fill="${INK.cream}" d="M141 94h2v6h-2z"/><circle cx="164" cy="99" r="3" fill="${INK.mustard}"/><circle cx="174" cy="99" r="3" fill="${INK.teal}"/><circle cx="184" cy="99" r="3" fill="${INK.red}"/><path fill="${INK.mustard}" d="M144 112h32v10h-32z"/>
    <path fill="${INK.charcoal}" d="M36 118h24v26H36zM66 118h24v26H66zM230 118h24v26h-24zM260 118h24v26h-24z"/><path fill="${INK.sky}" d="M40 122h16v9H40zM234 122h16v9h-16z"/><path fill="${INK.orange}" d="M70 122h16v9H70zM264 122h16v9h-16z"/><path fill="${INK.mustard}" d="M36 114h24v4H36zM260 114h24v4h-24z"/><path fill="${INK.teal}" d="M66 114h24v4H66zM230 114h24v4h-24z"/>`,
  antarctic: `<path fill="${INK.steel}" d="M0 0h320v180H0z"/><path fill="${INK.sky}" d="M0 96l52-40 34 26 46-48 58 56 40-26 90 52v64H0z"/><path fill="${INK.cream}" d="M52 56l34 26-20-2-14 10-14-12zM132 34l34 33-22-4-14 14-16-22z"/>
    <path fill="${INK.cream}" d="M0 122c60-14 130 8 200-2 50-8 90-4 120 2v58H0z"/>
    <path fill="${INK.navy}" d="M66 144h8v14h-8zM126 144h8v14h-8zM188 144h8v14h-8z"/><path fill="${INK.red}" d="M56 92h150v54H56z"/><path fill="${INK.darkRed}" d="M56 134h150v12H56z"/><path fill="${INK.cream}" d="M48 84h166v11H48z"/>
    <path fill="${INK.mustard}" d="M72 104h24v18H72zM108 104h24v18h-24z"/><path fill="${INK.navy}" d="M83 104h2v18h-2zM119 104h2v18h-2zM152 102h26v44h-26z"/><path fill="${INK.cream}" d="M157 107h16v12h-16z"/>
    <path fill="${INK.charcoal}" d="M248 40h4v104h-4z"/><path fill="${INK.orange}" d="M252 42h40l-10 11 10 11h-40z"/><path fill="${INK.red}" d="M226 132h24v20h-24zM256 136h22v16h-22z"/><path fill="${INK.darkRed}" d="M226 140h24v3h-24z"/>
    <g fill="${INK.cream}"><circle cx="24" cy="30" r="3"/><circle cx="70" cy="22" r="2.5"/><circle cx="110" cy="58" r="3"/><circle cx="176" cy="24" r="3"/><circle cx="214" cy="52" r="2.5"/><circle cx="232" cy="18" r="3"/><circle cx="296" cy="28" r="3"/><circle cx="304" cy="92" r="3"/><circle cx="30" cy="96" r="2.5"/><circle cx="234" cy="104" r="3"/></g>`,
  themepark: `<path fill="${INK.sky}" d="M0 0h320v180H0z"/><path fill="${INK.cream}" d="M0 0l320 40v26L0 12zM0 40l320 90v30L0 62z" opacity=".35"/><path fill="${INK.green}" d="M0 140c80-14 240-14 320 0v40H0z"/>
    <path fill="none" stroke="${INK.navy}" stroke-width="5" d="M94 78l-30 74M94 78l30 74"/><circle cx="94" cy="78" r="56" fill="none" stroke="${INK.red}" stroke-width="6"/><circle cx="94" cy="78" r="44" fill="none" stroke="${INK.cream}" stroke-width="2"/>
    <path stroke="${INK.red}" stroke-width="3" d="M94 22v112M38 78h112M54 38l80 80M134 38l-80 80"/><circle cx="94" cy="78" r="8" fill="${INK.mustard}"/>
    <path fill="${INK.mustard}" d="M86 22h16v12H86zM86 134h16v12H86z"/><path fill="${INK.teal}" d="M30 78h16v12H30zM142 78h16v12h-16z"/><path fill="${INK.orange}" d="M46 38h16v12H46zM126 118h16v12h-16z"/><path fill="${INK.cream}" d="M126 38h16v12h-16zM46 118h16v12H46z"/>
    <path fill="${INK.tan}" d="M184 150h116v12H184z"/><path fill="${INK.brown}" d="M194 98h5v54h-5zM218 98h5v54h-5zM261 98h5v54h-5zM285 98h5v54h-5z"/><path fill="${INK.mustard}" d="M236 98h12v54h-12z"/>
    <path fill="${INK.red}" d="M242 50l64 44H178z"/><path fill="${INK.cream}" d="M242 50l-14 44h-24zM242 50l14 44h24z"/><path fill="${INK.darkRed}" d="M178 94h128v8H178z"/><path fill="${INK.navy}" d="M241 34h2v18h-2z"/><path fill="${INK.orange}" d="M243 34l16 5-16 5z"/>
    <path fill="${INK.cream}" d="M203 118h14v12h-14zM268 122h14v12h-14z"/><path fill="${INK.brown}" d="M213 110h7v11h-7zM278 114h7v11h-7z"/>`,
  tomb: `<path fill="${INK.mustard}" d="M0 0h320v180H0z"/><circle cx="262" cy="34" r="20" fill="${INK.cream}"/><path fill="${INK.orange}" d="M0 48l40-10 46 6 60-12 66 10 54 12 54-8v60H0z"/>
    <path fill="${INK.tan}" d="M92 42h136l8 62H84z"/><path fill="${INK.cream}" d="M84 34h152v10H84z"/><path fill="${INK.darkBrown}" d="M148 66h24v38h-24z"/><path fill="${INK.cream}" d="M142 60h36v6h-36z"/>
    <path fill="${INK.brown}" d="M108 104V82h6V66l6-8h6l6 8v16h6v22zM182 104V82h6V66l6-8h6l6 8v16h6v22z"/><path fill="${INK.tan}" d="M0 104h320v24H0z"/>
    <path fill="${INK.cream}" d="M20 112V92l24-18 24 18v20z"/><path fill="${INK.brown}" d="M38 112l6-24 6 24z"/><path fill="${INK.teal}" d="M252 112V92l24-18 24 18v20z"/><path fill="${INK.navy}" d="M270 112l6-24 6 24z"/>
    <path fill="${INK.darkBrown}" d="M0 124h320v56H0z"/><path fill="${INK.navy}" d="M96 132h128v48H96z"/><path fill="${INK.mustard}" d="M100 172h120v8H100zM106 150h4v22h-4zM210 150h4v22h-4z"/><path fill="${INK.orange}" d="M102 150q6-16 12 0zM206 150q6-16 12 0z"/>
    <path fill="${INK.cream}" d="M148 172v-22q0-14 12-14t12 14v22z"/><path fill="${INK.red}" d="M148 152h24v4h-24zM148 162h24v4h-24z"/><path fill="${INK.tan}" d="M40 124h16v8h10v8h10v8h10v8h10v16H40z"/>`,
  roadhouse: `<path fill="${INK.orange}" d="M0 0h320v180H0z"/><path fill="${INK.mustard}" d="M0 50h320v60H0z"/><circle cx="66" cy="88" r="34" fill="${INK.cream}"/>
    <path fill="${INK.darkRed}" d="M0 88h30l10-10h52l14 22h22l12-14h70l16 14h94v24H0z"/><path fill="${INK.red}" d="M0 104h320v76H0z"/>
    <path fill="${INK.navy}" d="M0 152h320v28H0z"/><path fill="${INK.cream}" d="M14 164h36v4H14zM86 164h36v4H86zM158 164h36v4h-36zM230 164h36v4h-36z"/>
    <path fill="${INK.brown}" d="m280 40 4 0 12 88h-6l-10-74-10 74h-6z"/><path fill="none" stroke="${INK.darkBrown}" stroke-width="3" d="M269 96h26M272 74h18"/><circle cx="281" cy="38" r="21" fill="none" stroke="${INK.darkBrown}" stroke-width="7" stroke-dasharray="8 4"/><circle cx="281" cy="38" r="4" fill="${INK.darkBrown}"/>
    <path fill="${INK.tan}" d="M106 92h138v44H106z"/><path fill="${INK.brown}" d="M98 92l14-16h126l14 16z"/><path fill="${INK.darkBrown}" d="M166 104h20v32h-20zM120 104h28v16h-28zM204 104h28v16h-28z"/>
    <path fill="${INK.cream}" d="M78 72h140v6H78z"/><path fill="${INK.darkRed}" d="M78 56h140v16H78z"/><path fill="${INK.cream}" d="M92 78h8v66h-8zM196 78h8v66h-8z"/>
    <path fill="${INK.cream}" d="M116 108h20v38h-20z"/><path fill="${INK.navy}" d="M119 112h14v9h-14z"/><path fill="${INK.red}" d="M116 125h20v7h-20z"/><path fill="${INK.teal}" d="M160 108h20v38h-20z"/><path fill="${INK.navy}" d="M163 112h14v9h-14z"/><path fill="${INK.mustard}" d="M160 125h20v7h-20z"/>
    <path fill="${INK.brown}" d="M8 138l10-4 12-14h28l14 14 14 3v11H8z"/><path fill="${INK.navy}" d="M24 133l9-9h9v9zM46 124h9l9 9H46z"/><circle cx="24" cy="148" r="7" fill="${INK.darkBrown}"/><circle cx="70" cy="148" r="7" fill="${INK.darkBrown}"/>`,
};

/**
 * Picture for a map. Imported maps can look like anything, so theirs is a
 * neutral survey sheet of made-up contours, never a poster promising a style
 * the map does not have.
 */
export function mapPicture(map: Pick<MapSummary, 'id' | 'imported'>): SVGSVGElement {
  const own = !map.imported && SCENES[map.id];
  if (own) return scene(own);
  let n = hash(map.id);
  const rnd = () => ((n = Math.imul(n ^ (n >>> 15), 2246822519) + 374761393) >>> 0) / 4294967296;
  let body = `<path fill="${INK.steel}" d="M0 0h320v180H0z"/>`;
  for (let hill = 0; hill < 3; hill++) {
    const cx = 40 + hill * 110 + rnd() * 40, cy = 40 + rnd() * 100, size = 50 + rnd() * 45;
    const wobble = Array.from({ length: 10 }, () => 0.75 + rnd() * 0.5);
    for (let ring = 5; ring > 0; ring--) {
      const pts = wobble.map((k, i) => {
        const a = (i / 10) * Math.PI * 2, d = (size * ring * k) / 5;
        return `${(cx + Math.cos(a) * d * 1.3).toFixed(0)} ${(cy + Math.sin(a) * d).toFixed(0)}`;
      });
      body += `<path fill="none" stroke="${INK.cream}" stroke-opacity=".7" stroke-width="1.5" stroke-linejoin="round" d="M${pts.join('L')}z"/>`;
    }
  }
  return scene(body);
}

/** Leaflets that cover a blinded hunter's view. */
export function leaflets(): HTMLElement[] {
  let n = 7;
  const rnd = () => ((n = (n * 48271) % 2147483647) / 2147483647);
  return Array.from({ length: 24 }, (_, i) => {
    const el = h('div', { class: 'leaflet' }, POSTERS[i % POSTERS.length]!.headline);
    const art = POSTERS[i % POSTERS.length]!;
    el.style.cssText = `left:${(i % 6) * 17 - 4 + rnd() * 6}%;top:${Math.floor(i / 6) * 26 - 6 + rnd() * 8}%;rotate:${rnd() * 60 - 30}deg;background:${INK[art.paper]};color:${INK[art.main]}`;
    return el;
  });
}
