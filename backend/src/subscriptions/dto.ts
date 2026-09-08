import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateCheckoutDto {
  @IsString()
  @IsIn(['pro', 'premium', 'go'])
  plan_id: string;

  @IsString()
  @IsIn(['monthly', 'semester'])
  billing_period: 'monthly' | 'semester';
}

export class StartTrialDto {
  @IsOptional()
  @IsString()
  @MaxLength(256)
  device_hash?: string;
}

export class FeatureCheckDto {
  @IsString()
  @MaxLength(80)
  feature_key: string;
}

export class ConsumeAiCreditDto {
  @IsString()
  @MaxLength(80)
  action: string;
}
