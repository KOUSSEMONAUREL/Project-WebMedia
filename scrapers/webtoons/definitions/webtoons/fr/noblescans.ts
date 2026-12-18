import { BlossomScansScraper } from './blossomscans';

export class NobleScansScraper extends BlossomScansScraper {
  override readonly name = 'Noble Scans';
  override readonly baseUrl = 'https://noble-scans.com';
  override readonly lang = 'fr';
}
