import { KeyoappV2Scraper } from '../../../engine/keyoappv2';

export class MistscansScraper extends KeyoappV2Scraper {
  constructor() { super('Mist Scans', 'https://mistscans.to', 'en'); }
}
