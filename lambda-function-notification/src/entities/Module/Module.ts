import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany
    } from 'typeorm';
    import { Permission } from '../Permission/Permission';
    
    @Entity({ name: 'modules' })
    export class Module {
    @PrimaryGeneratedColumn()
    id!: number;
    
    @Column({ unique: true, length: 100 })
    name!: string;
    
    @Column({ type: 'text', nullable: true })
    description?: string;
    
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
    
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
    
    @OneToMany(() => Permission, (p) => p.module)
    permissions!: Permission[];
    }
    
    