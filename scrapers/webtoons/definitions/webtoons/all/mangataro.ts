import { MangaTaroEngine } from '../../../engine/mangataro';

export class MangaTaroScraper extends MangaTaroEngine {
  readonly name = 'MangaTaro';
  readonly baseUrl = 'https://mangataro.org';
  readonly lang = 'en';
}
