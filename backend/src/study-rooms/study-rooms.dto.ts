import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDefined, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
export class CreateStudyRoomDto {
  @IsString() @MinLength(1) @MaxLength(80) name!: string;
  @IsOptional() @IsBoolean() open?: boolean;
}
export class OpenJoinStudyRoomDto {
  @IsUUID() roomId!: string;
}
export class VisibilityStudyRoomDto {
  @IsBoolean() open!: boolean;
}
export class JoinStudyRoomDto {
  @IsString() @Matches(/^[a-f0-9]{48}$/) invite!: string;
}
export class StudyDescriptionDto {
  @IsIn(['offer', 'answer']) type!: 'offer' | 'answer';
  @IsString() @MinLength(1) @MaxLength(100000) sdp!: string;
}
export class StudyTrackDto {
  @IsIn(['camera', 'microphone']) trackName!: string;
  @IsString() @Matches(/^[0-9]{1,4}$/) mid!: string;
}
export class PublishStudyDto {
  @IsDefined() @ValidateNested() @Type(() => StudyDescriptionDto) sessionDescription!: StudyDescriptionDto;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2) @ValidateNested({ each: true }) @Type(() => StudyTrackDto) tracks!: StudyTrackDto[];
}
export class SubscribeStudyDto {
  @IsUUID() sourceId!: string;
}
export class AnswerStudyDto {
  @IsString() @Matches(/^[a-zA-Z0-9_-]{1,128}$/) sessionId!: string;
  @IsDefined() @ValidateNested() @Type(() => StudyDescriptionDto) sessionDescription!: StudyDescriptionDto;
}
export class StudyTimerDto {
  @IsIn(['start', 'pause', 'reset', 'lengths']) action!: 'start' | 'pause' | 'reset' | 'lengths';
  @IsOptional() @IsIn(['focus', 'break']) phase?: 'focus' | 'break';
  @ValidateIf(o => o.action === 'lengths') @IsInt() @Min(1) @Max(120) focusMinutes?: number;
  @ValidateIf(o => o.action === 'lengths') @IsInt() @Min(1) @Max(120) breakMinutes?: number;
}
export class StudyMessageDto {
  @IsString() @MinLength(1) @MaxLength(500) text!: string;
}
export class LockStudyRoomDto {
  @IsBoolean() locked!: boolean;
}
