import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import type { Audience, EntityType, ProposedChange } from "@fundordonate/dashboard-access";

export class DashboardAccessChangeDto implements ProposedChange {
  @ApiProperty({ enum: ["business", "consumer"] })
  @IsIn(["business", "consumer"])
  surface!: Audience;

  @ApiProperty({ enum: ["section", "page"] })
  @IsIn(["section", "page"])
  entityType!: EntityType;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  entityKey!: string;

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}

export class PreviewDashboardAccessDto {
  @ApiProperty({ type: [DashboardAccessChangeDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DashboardAccessChangeDto)
  changes!: DashboardAccessChangeDto[];
}

export class SaveDashboardAccessDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  catalogVersion!: string;

  @ApiProperty({ type: [DashboardAccessChangeDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DashboardAccessChangeDto)
  changes!: DashboardAccessChangeDto[];
}

export class VerifyPreviewTokenDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  token!: string;
}

export class DashboardAccessAuditQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
