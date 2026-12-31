/**
 * Whose work the maps of the real cities are, and under which licences: in the settings, and in the pause of a run
 * in such a city. No address is written out, each one is a link in words. The licences ask for all of them.
 */
import type { RealName } from '../cities/names';
import { t } from '../lang';
import { el } from './dom';

type Link = readonly [label: string, href: string];

const OSM: Link = ['OpenStreetMap', 'https://www.openstreetmap.org/copyright'];
const ODBL: Link = ['ODbL', 'https://opendatacommons.org/licenses/odbl/1-0/'];

const HEIGHTS: Record<RealName, readonly Link[]> = {
  messina: [
    ['Regione Siciliana', 'https://www.sitr.regione.sicilia.it'],
    ['Ministero dell’Ambiente', 'https://www.mase.gov.it'],
    ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
  ],
  gent: [
    ['Digitaal Vlaanderen', 'https://www.vlaanderen.be/datavindplaats/catalogus/digitaal-hoogtemodel-vlaanderen-ii-dtm-raster-1-m'],
    ['Modellicentie Gratis Hergebruik', 'https://data.vlaanderen.be/id/licentie/modellicentie-gratis-hergebruik/v1.0'],
  ],
};

const CHANGE_A_NAME = 'https://github.com/Fabrimat/downtown-abyss/issues';

function link([label, href]: Link): HTMLAnchorElement {
  const a = el('a', 'btn plain', el('span', 'btn-text', label));
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

export function sourcesBody(cities: readonly RealName[]): HTMLElement {
  const links = (all: readonly Link[]): HTMLElement => el('div', 'source-links', ...all.map(link));
  return el(
    'div',
    'form sources',
    ...cities.map((city) =>
      el(
        'section',
        '',
        el('h3', '', t(`title.real_${city}`)),
        el('p', '', t('sources.map')),
        links([OSM, ODBL]),
        el('p', '', t(`sources.heights_${city}`)),
        links(HEIGHTS[city]),
        ...(city === 'messina' ? [el('p', '', t('sources.shops')), links([[t('sources.ask'), CHANGE_A_NAME]])] : []),
      ),
    ),
  );
}
