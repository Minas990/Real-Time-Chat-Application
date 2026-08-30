class userMsg
{
    id:string;
    email:string;
    name:string;
}

export class UserCreatedMessage extends userMsg
{
    welcomeMessage:string;
}

export class UserDeletedMessage extends userMsg
{
    farewellMessage:string;
}