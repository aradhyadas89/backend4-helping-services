import { getUserModel } from '../models/User';
import { NotFoundException, BadRequestException } from '../middlewares/errorHandler';
import { UserRole } from '../types';
import { auditLogService } from './auditLogService';

export const userManagementService = {
  async getUsers(params: { role?: string; limit?: number; skip?: number }): Promise<any[]> {
    const UserModel = getUserModel();
    const query: any = {};

    if (params.role && params.role !== 'all') {
      query.role = params.role;
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const users = await UserModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return users.map((u) => u.toJSON());
  },

  async getUserById(userId: string): Promise<any> {
    const UserModel = getUserModel();
    let user = null;
    if (userId.match(/^[0-9a-fA-F]{24}$/)) {
      user = await UserModel.findById(userId);
    }
    if (!user) {
      user = await UserModel.findOne({
        $or: [{ email: userId.toLowerCase().trim() }, { mobile: userId }, { phone: userId }],
      });
    }

    if (!user) {
      throw new NotFoundException(`User not found with identifier: ${userId}`);
    }

    return user.toJSON();
  },

  async createUser(
    payload: {
      name: string;
      email: string;
      mobile?: string;
      phone?: string;
      college?: string;
      collegeName?: string;
      address?: string;
      currentAddress?: string;
      role?: UserRole;
      is_active?: boolean;
      password?: string;
    },
    adminEmail = 'helpingservicesteam@gmail.com'
  ): Promise<any> {
    const UserModel = getUserModel();

    const existingUser = await UserModel.findOne({ email: payload.email.toLowerCase().trim() });
    if (existingUser) {
      throw new BadRequestException(`User already exists with email: ${payload.email}`);
    }

    const user = await UserModel.create({
      name: payload.name.trim(),
      email: payload.email.toLowerCase().trim(),
      mobile: payload.mobile || payload.phone || '',
      phone: payload.phone || payload.mobile || '',
      college: payload.college || payload.collegeName || '',
      collegeName: payload.collegeName || payload.college || '',
      address: payload.address || payload.currentAddress || '',
      currentAddress: payload.currentAddress || payload.address || '',
      role: payload.role || 'user',
      is_active: payload.is_active !== undefined ? payload.is_active : true,
      isVerified: true,
    });

    await auditLogService.recordAction({
      adminEmail,
      action: 'CREATE_USER',
      resourceType: 'user',
      resourceId: user._id.toString(),
      details: {
        email: user.email,
        role: user.role,
        name: user.name,
      },
    });

    return user.toJSON();
  },

  async getUserStats(): Promise<any> {
    const UserModel = getUserModel();

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      activeUsers,
      inactiveUsers,
      roleAggregation,
      newUsersToday,
      newUsersThisWeek,
    ] = await Promise.all([
      UserModel.countDocuments().catch(() => 0),
      UserModel.countDocuments({ is_active: true }).catch(() => 0),
      UserModel.countDocuments({ is_active: false }).catch(() => 0),
      UserModel.aggregate([
        {
          $group: {
            _id: '$role',
            count: { $sum: 1 },
          },
        },
      ]).catch(() => []),
      UserModel.countDocuments({ createdAt: { $gte: startOfToday } }).catch(() => 0),
      UserModel.countDocuments({ createdAt: { $gte: sevenDaysAgo } }).catch(() => 0),
    ]);

    const roleBreakdown: Record<string, number> = {
      user: 0,
      partner: 0,
      admin: 0,
    };

    (roleAggregation || []).forEach((r: any) => {
      if (r._id) {
        roleBreakdown[r._id] = r.count;
      }
    });

    return {
      total_users: totalUsers,
      active_users: activeUsers,
      inactive_users: inactiveUsers,
      role_breakdown: roleBreakdown,
      new_users_today: newUsersToday,
      new_users_this_week: newUsersThisWeek,
    };
  },

  async updateUserStatus(userId: string, isActive: boolean, adminEmail = 'helpingservicesteam@gmail.com'): Promise<any> {
    const UserModel = getUserModel();
    const user = await UserModel.findById(userId);

    if (!user) {
      throw new NotFoundException(`User not found with ID: ${userId}`);
    }

    user.is_active = isActive;
    await user.save();

    await auditLogService.recordAction({
      adminEmail,
      action: isActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
      resourceType: 'user',
      resourceId: user._id.toString(),
      details: { email: user.email, is_active: isActive },
    });

    return user.toJSON();
  },

  async updateUserRole(userId: string, role: UserRole, adminEmail = 'helpingservicesteam@gmail.com'): Promise<any> {
    const UserModel = getUserModel();
    const user = await UserModel.findById(userId);

    if (!user) {
      throw new NotFoundException(`User not found with ID: ${userId}`);
    }

    const oldRole = user.role;
    user.role = role;
    await user.save();

    await auditLogService.recordAction({
      adminEmail,
      action: 'UPDATE_USER_ROLE',
      resourceType: 'user',
      resourceId: user._id.toString(),
      details: { email: user.email, previous_role: oldRole, new_role: role },
    });

    return user.toJSON();
  },

  async deleteUser(userId: string, adminEmail = 'helpingservicesteam@gmail.com'): Promise<void> {
    const UserModel = getUserModel();
    const user = await UserModel.findById(userId);

    if (!user) {
      throw new NotFoundException(`User not found with ID: ${userId}`);
    }

    await UserModel.findByIdAndDelete(userId);

    await auditLogService.recordAction({
      adminEmail,
      action: 'DELETE_USER',
      resourceType: 'user',
      resourceId: userId,
      details: { email: user.email, name: user.name },
    });
  },
};
