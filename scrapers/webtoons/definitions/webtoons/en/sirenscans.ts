import { KeyoappV2Scraper } from '../../../engine/keyoappv2';

export class SirenscansScraper extends KeyoappV2Scraper {
  constructor() { super('Siren Scans', 'https://sirenscans.net', 'en'); }
}
