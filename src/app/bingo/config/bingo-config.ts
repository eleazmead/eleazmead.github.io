import { InjectionToken } from '@angular/core';
import bundledConfig from './bingo.config.json';
import { ConfigResult, validateBingoConfig } from './bingo-config-validator';

export * from './bingo-config-validator';

/** The validated bundled config, or its list of problems. Tests override it with fixtures. */
export const BINGO_CONFIG = new InjectionToken<ConfigResult>('BINGO_CONFIG', {
  providedIn: 'root',
  factory: () => validateBingoConfig(bundledConfig),
});
