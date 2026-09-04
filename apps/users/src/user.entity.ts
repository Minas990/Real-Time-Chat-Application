import { IsEmail, IsNotEmpty, IsString, IsUUID, IsDateString, IsOptional, IsEmpty } from "class-validator";

export class UserEntity {
  @IsEmpty()
  id: string;

  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsDateString()
  @IsOptional()
  createdAt?: string;


  constructor(partial: Partial<UserEntity>) {
    Object.assign(this, partial);
  }
}