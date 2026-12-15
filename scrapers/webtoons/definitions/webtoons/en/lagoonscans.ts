import { MangaThemesiaScraper } from '../../../engine/mangathemesia';

export class LagoonScansScraper extends MangaThemesiaScraper {
  constructor() {
    super('Lagoon Scans', 'https://lagoonscans.net', 'en');
  }
}

export default LagoonScansScraper;
