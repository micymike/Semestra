import { IsString, IsBoolean, IsNumber, IsArray, ValidateNested, IsOptional, IsObject } from 'class-validator';
import { Type } from 'class-transformer';

export class VisualObjectDto {
  @IsString()
  type: string;

  @IsString()
  id: string;

  @IsOptional() @IsString()
  expression?: string;

  @IsOptional() @IsString()
  color?: string;

  @IsOptional() @IsArray()
  x_range?: [number, number];

  @IsOptional() @IsNumber()
  x?: number;

  @IsOptional() @IsNumber()
  y?: number;

  @IsOptional() @IsString()
  label?: string;

  @IsOptional() @IsArray()
  components?: [number, number];

  @IsOptional() @IsArray()
  origin?: [number, number];

  @IsOptional() @IsString()
  latex?: string;

  @IsOptional() @IsString()
  position?: string;

  @IsOptional() @IsString()
  shape?: string;

  @IsOptional() @IsObject()
  params?: Record<string, number>;

  @IsOptional() @IsString()
  content?: string;

  @IsOptional() @IsArray()
  y_range?: [number, number];

  @IsOptional() @IsString()
  x_label?: string;

  @IsOptional() @IsString()
  y_label?: string;
}

export class VisualAnimationDto {
  @IsString()
  action: string;

  @IsOptional() @IsString()
  target?: string;

  @IsOptional() @IsString()
  from?: string;

  @IsOptional() @IsString()
  to?: string;

  @IsOptional() @IsArray()
  components?: [number, number];

  @IsOptional() @IsNumber()
  duration?: number;

  @IsOptional() @IsString()
  color?: string;
}

export class VisualSceneDto {
  @IsString()
  id: string;

  @IsString()
  narration: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VisualObjectDto)
  objects: VisualObjectDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VisualAnimationDto)
  animations: VisualAnimationDto[];
}

export class VisualPlanDto {
  @IsString()
  concept: string;

  @IsString()
  title: string;

  @IsNumber()
  duration_estimate: number;

  @IsBoolean()
  requires_narration: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VisualSceneDto)
  scenes: VisualSceneDto[];
}

export class CreateVisualizationDto {
  @ValidateNested()
  @Type(() => VisualPlanDto)
  visualPlan: VisualPlanDto;

  @IsOptional() @IsString()
  sessionId?: string;
}