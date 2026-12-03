import { KeyoappV2Scraper } from '../../../engine/keyoappv2';

export class LunatoonsScraper extends KeyoappV2Scraper {
  constructor() { super('Luna Toons', 'https://lunatoons.net', 'en'); }
}
