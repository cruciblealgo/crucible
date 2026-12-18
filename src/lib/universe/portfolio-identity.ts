import { INDIA_PORTFOLIO_IR_VERSION, portfolioStrategyHash } from './portfolio-strategy';
import { conditionalPortfolioStrategyHash } from './conditional-portfolio-strategy';
import type { AnyIndiaPortfolioStrategy } from './portfolio-revisions';

export function anyPortfolioStrategyHash(strategy: AnyIndiaPortfolioStrategy): string {
  return strategy.schema_version === INDIA_PORTFOLIO_IR_VERSION ? portfolioStrategyHash(strategy) : conditionalPortfolioStrategyHash(strategy);
}
