import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";
import { MessageStatus } from "./message.status";


@Entity()

@Index(["senderId", "receiverId"])
export class Message 
{
    @PrimaryGeneratedColumn()
    id: number;
    @Column()
    content: string;
    @Column()
    senderId: string;
    @Column()
    receiverId: string;
    @CreateDateColumn()
    createdAt: Date;
    @Column({
        type: "enum",
        enum: MessageStatus,
        default: MessageStatus.SENT
    })
    status: MessageStatus;
}