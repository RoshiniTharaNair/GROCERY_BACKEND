import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    Index,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    JoinColumn,
  } from "typeorm";
  import { Employee } from "../Employee/Employee";
  
  @Entity({ name: "employee_sessions" })
  @Index("idx_emp_sessions_token", ["token"], { unique: true })
  @Index("idx_emp_sessions_employee", ["employeeId"])
  export class EmployeeSession {
    @PrimaryGeneratedColumn()
    id!: number;
  
    @ManyToOne(() => Employee, { onDelete: "CASCADE", nullable: false })
    @JoinColumn({ name: "employee_id" })
    employee!: Employee;
  
    @Column({ name: "employee_id", type: "int" })
    employeeId!: number;
  
    /** Firebase UID (denormalized for quick lookups) */
    @Column({ name: "firebase_uid", type: "varchar", length: 255, nullable: true })
    firebaseUid?: string | null;
  
    /** Your API session token returned to the client and used in Authorization header */
    @Column({ name: "token", type: "varchar", length: 255, unique: true })
    token!: string;
  
    /** Optional storage of Firebase ID token used to establish the session (not required) */
    @Column({ name: "firebase_id_token", type: "text", nullable: true })
    firebaseIdToken?: string | null;
  
    /** When the session becomes valid (usually now) */
    @Column({ name: "issued_at", type: "timestamptz" })
    issuedAt!: Date;
  
    /** When the session expires (e.g., +7 days) */
    @Column({ name: "expires_at", type: "timestamptz" })
    expiresAt!: Date;
  
    /** If set, session is revoked (logout, admin action, etc.) */
    @Column({ name: "revoked_at", type: "timestamptz", nullable: true })
    revokedAt?: Date | null;
  
    /** Optional client hints */
    @Column({ name: "ip_address", type: "varchar", length: 64, nullable: true })
    ipAddress?: string | null;
  
    @Column({ name: "user_agent", type: "varchar", length: 1024, nullable: true })
    userAgent?: string | null;
  
    @CreateDateColumn({ name: "created_at" })
    createdAt!: Date;
  
    @UpdateDateColumn({ name: "updated_at" })
    updatedAt!: Date;
  }
  