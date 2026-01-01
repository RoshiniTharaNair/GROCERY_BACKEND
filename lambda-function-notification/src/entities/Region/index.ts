import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    Index,
  } from 'typeorm';
  
  @Entity({ name: 'regions' })
  export class Region {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @Index({ unique: true })
    @Column({ type: 'varchar', length: 100 })
    name!: string;
  
    @Column({ type: 'text', nullable: true })
    description?: string;

    @Index({ unique: true })
    @Column({ name: 'code', type: 'varchar', length: 16 })
    code!: string;
  
    // NEW: Optional image URL for the region
    @Column({ name: 'image_url', type: 'text', nullable: true })
    imageUrl?: string;
  
    @CreateDateColumn({ name: 'created_at' })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: 'updated_at' })
    updatedAt!: Date;
  }
  