import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { UsersService } from './users.service';
import { UserEntity } from './user.entity';

@Controller()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async getAll()
  {
    return this.usersService.getAllUsers();
  }

  @Get(':id')
  async getById(@Param('id') id: string)
  {
    return this.usersService.getUserById(id);
  }

  @Post()
  async create(@Body() user: UserEntity)
  {
    //tommorow: add uniquness for email
    return this.usersService.create(user);
  }

  @Delete(
':id'
  )
  async deleteById(@Param('id') id: string)
  {
    return this.usersService.deleteUserById(id);
  }
}
