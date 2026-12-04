import { KeyoappV2Scraper } from '../../../engine/keyoappv2';

export class TimelesstoonsScraper extends KeyoappV2Scraper {
  constructor() { super('TimelessToons', 'https://timelesstoons.net', 'en'); }
}
