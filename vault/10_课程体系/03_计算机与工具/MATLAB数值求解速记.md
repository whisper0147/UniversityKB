---
title: MATLAB 偏微分方程数值求解速记
course: 计算机与工具
category: 课程体系
order: 11
tags:
  - MATLAB
  - 数值计算
  - 偏微分方程
summary: 提炼 pdetool 图形界面与 pdepe 命令行函数求解椭圆、抛物、双曲方程的标准流程与代码模板。
---

# MATLAB 偏微分方程数值求解速记

本页提炼自 [[02_分离变量法]] 第 2.3 节，用于课程实验与仿真作业速查。

## 一、pdetool 图形界面（二维有界区域有限元）

支持平面区域 $\Omega \subset \mathbf{R}^2$ 上的三类二阶方程：
- **椭圆型**：$-\operatorname{div}(c\operatorname{grad} u) + au = f$
- **抛物型**：$d u_t - \operatorname{div}(c\operatorname{grad} u) + au = f$
- **双曲型**：$d u_{tt} - \operatorname{div}(c\operatorname{grad} u) + au = f$

**标准六步操作**：
1. 在画布通过矩形、圆、多边形的并交差定义区域 $\Omega$；
2. 切换至边界模式逐段指定 Dirichlet（$hu=r$）或 Neumann（$\boldsymbol{n}\cdot(c\operatorname{grad} u)+qu=g$）；
3. 在 PDE Specification 中选定方程类型并填写系数 $c, a, f, d$；
4. 初始化并加密三角形网格（Initialize / Refine / Jiggle Mesh）；
5. 抛物与双曲型在 Solve Parameters 中填写初值与时间网格（如 `0:0.1:1`）；
6. 求解并绘制 2D/3D 曲面或导出解向量。

## 二、pdepe() 命令行函数（一维抛物/椭圆型，不支持波动方程）

标准方程形式（$m = 0, 1, 2$ 分别对应直角、柱对称、球对称）：
$$c\left(x,t,u,\frac{\partial u}{\partial x}\right)\frac{\partial u}{\partial t} = x^{-m}\frac{\partial}{\partial x}\left(x^m f\left(x,t,u,\frac{\partial u}{\partial x}\right)\right) + s\left(x,t,u,\frac{\partial u}{\partial x}\right)$$

边界条件标准形式：$p(x,t,u) + q(x,t)f(x,t,u,u_x) = 0$。

```matlab
x = linspace(0, 1, 20);
t = linspace(0, 2, 10);
sol = pdepe(0, @pdefun, @icfun, @bcfun, x, t);
surf(x, t, sol(:,:,1));

function [c, f, s] = pdefun(x, t, u, dudx)
    c = pi^2; f = dudx; s = 0;
end
function u0 = icfun(x)
    u0 = sin(pi * x);
end
function [pl, ql, pr, qr] = bcfun(xl, ul, xr, ur, t)
    pl = ul; ql = 0;
    pr = pi * exp(-t); qr = 1;
end
```
