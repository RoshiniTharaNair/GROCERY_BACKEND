import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn
  } from 'typeorm';
  
  @Entity({ name: 'cuisine_types' })
  export class CuisineType {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @Column({ unique: true, length: 50 })
    name!: string;
  
    @Column({ name: 'image_url', type: 'varchar', length: 255, nullable: true })
    imageUrl?: string;
    
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  
  }
  