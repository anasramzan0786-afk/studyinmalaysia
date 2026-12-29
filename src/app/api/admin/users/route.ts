import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { normalizeRole, validateUserPayload } from '@/lib/validators';

export async function GET() {
  try {
    const session = await getAuthSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const users = await db.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        branch: true,
        designation: true,
        active: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ users });
  } catch (error: any) {
    console.error('Failed to fetch users:', error);
    return NextResponse.json({ error: 'Failed to fetch team users' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await request.json();

    let validatedUser;
    try {
      validatedUser = validateUserPayload(body);
    } catch (error: any) {
      return NextResponse.json({ error: error.message || 'Invalid user payload.' }, { status: 400 });
    }

    const { name, email, password, role } = validatedUser;
    const branch = typeof body.branch === 'string' && body.branch.trim() ? body.branch.trim() : null;
    const designation = typeof body.designation === 'string' && body.designation.trim() ? body.designation.trim() : null;
    const normalizedEmail = email.trim().toLowerCase();

    // Check if user already exists
    const existing = await db.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      return NextResponse.json(
        { error: 'A user with this email address already exists.' },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await db.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role: role === 'ADMIN' ? 'ADMIN' : 'COUNSELOR',
        branch,
        designation,
        active: true,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        branch: true,
        designation: true,
        active: true,
        createdAt: true,
      },
    });

    // Record Audit Log
    await db.auditLog.create({
      data: {
        title: `Created User Account: ${newUser.name}`,
        action: 'CREATE',
        target: newUser.email,
        details: `Assigned Role: ${newUser.role}`,
      },
    });

    return NextResponse.json({ success: true, user: newUser }, { status: 201 });
  } catch (error: any) {
    console.error('Failed to create user:', error);
    return NextResponse.json({ error: error.message || 'Failed to create user' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const adminConfirmed = request.headers.get('x-admin-confirm') === 'true';
    if (!adminConfirmed) {
      return NextResponse.json({ error: 'Admin confirmation required for destructive actions.' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const deletedUser = await db.user.delete({
      where: { id },
    });

    // Record Audit Log
    await db.auditLog.create({
      data: {
        title: `Deleted User Account: ${deletedUser.name}`,
        action: 'DELETE',
        target: deletedUser.email,
        details: `Removed user account from Supabase database.`,
      },
    });

    return NextResponse.json({ success: true, user: deletedUser });
  } catch (error: any) {
    console.error('Failed to delete user:', error);
    return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const { id, active, password, role, name, branch, designation } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const updateData: any = {};
    if (typeof active === 'boolean') updateData.active = active;
    if (typeof name === 'string' && name.trim()) updateData.name = name.trim();
    if (branch !== undefined) updateData.branch = typeof branch === 'string' && branch.trim() ? branch.trim() : null;
    if (designation !== undefined) updateData.designation = typeof designation === 'string' && designation.trim() ? designation.trim() : null;

    const normalizedRole = normalizeRole(role);
    if (role !== undefined && normalizedRole === null) {
      return NextResponse.json({ error: 'Role must be ADMIN or COUNSELOR.' }, { status: 400 });
    }
    if (normalizedRole) {
      updateData.role = normalizedRole;
    }

    if (password !== undefined) {
      const trimmedPassword = String(password).trim();
      if (trimmedPassword.length < 8) {
        return NextResponse.json({ error: 'Password must be at least 8 characters long.' }, { status: 400 });
      }
      updateData.password = await bcrypt.hash(trimmedPassword, 10);
    }

    const updatedUser = await db.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        branch: true,
        designation: true,
        active: true,
      },
    });

    return NextResponse.json({ success: true, user: updatedUser });
  } catch (error: any) {
    console.error('Failed to update user:', error);
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
  }
}
