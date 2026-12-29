import { MadaraScraper } from '../../../engine/madara';
export class ManhuahotScraper extends MadaraScraper {
  protected override readonly useLoadMoreRequest = 'Never';

  constructor() { super('ManhuaHot', 'https://manhuahot.com', 'en'); }
}
