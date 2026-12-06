// Minimal type declarations for the parts of matter-js (https://brm.io/matter-js/) this page uses.
// Written by hand so the project needs only the library itself.
declare module 'matter-js' {
  export interface Vector {
    x: number;
    y: number;
  }

  export interface CollisionFilter {
    category?: number;
    mask?: number;
    group?: number;
  }

  export interface IBodyDefinition {
    label?: string;
    isStatic?: boolean;
    isSensor?: boolean;
    angle?: number;
    density?: number;
    friction?: number;
    frictionAir?: number;
    frictionStatic?: number;
    restitution?: number;
    slop?: number;
    inertia?: number;
    chamfer?: { radius: number | number[] };
    collisionFilter?: CollisionFilter;
    parts?: Body[];
    plugin?: Record<string, unknown>;
  }

  export interface Body {
    id: number;
    label: string;
    position: Vector;
    positionPrev: Vector;
    velocity: Vector;
    angle: number;
    angularVelocity: number;
    speed: number;
    mass: number;
    isStatic: boolean;
    isSensor: boolean;
    vertices: Vector[];
    parts: Body[];
    parent: Body;
    circleRadius?: number;
    restitution: number;
    friction: number;
    collisionFilter: Required<CollisionFilter>;
    plugin: Record<string, unknown>;
    force: Vector;
  }

  export interface Constraint {
    bodyA: Body | null;
    bodyB: Body | null;
    pointA: Vector;
    pointB: Vector;
  }

  export interface IConstraintDefinition {
    bodyA?: Body;
    bodyB?: Body;
    pointA?: Vector;
    pointB?: Vector;
    length?: number;
    stiffness?: number;
    damping?: number;
  }

  export interface Pair {
    bodyA: Body;
    bodyB: Body;
    isActive: boolean;
    collision: { normal: Vector; depth: number };
  }

  export interface IEventCollision {
    pairs: Pair[];
  }

  export interface Composite {
    bodies: Body[];
  }

  export interface Engine {
    world: Composite;
    gravity: { x: number; y: number; scale: number };
    positionIterations: number;
    velocityIterations: number;
    constraintIterations: number;
    enableSleeping: boolean;
    timing: { timestamp: number; timeScale: number };
  }

  export const Engine: {
    create(options?: Partial<Pick<Engine, 'positionIterations' | 'velocityIterations' | 'constraintIterations' | 'enableSleeping'>>): Engine;
    update(engine: Engine, delta?: number): Engine;
    clear(engine: Engine): void;
  };

  export const Bodies: {
    rectangle(x: number, y: number, width: number, height: number, options?: IBodyDefinition): Body;
    circle(x: number, y: number, radius: number, options?: IBodyDefinition, maxSides?: number): Body;
    polygon(x: number, y: number, sides: number, radius: number, options?: IBodyDefinition): Body;
  };

  export const Body: {
    create(options: IBodyDefinition): Body;
    setPosition(body: Body, position: Vector, updateVelocity?: boolean): void;
    setAngle(body: Body, angle: number, updateVelocity?: boolean): void;
    setVelocity(body: Body, velocity: Vector): void;
    getVelocity(body: Body): Vector;
    setAngularVelocity(body: Body, velocity: number): void;
    applyForce(body: Body, position: Vector, force: Vector): void;
    setStatic(body: Body, isStatic: boolean): void;
    setMass(body: Body, mass: number): void;
  };

  export const Composite: {
    add(composite: Composite, object: Body | Constraint | (Body | Constraint)[]): Composite;
    remove(composite: Composite, object: Body | Constraint | (Body | Constraint)[]): Composite;
    allBodies(composite: Composite): Body[];
  };

  export const Constraint: {
    create(options: IConstraintDefinition): Constraint;
  };

  export const Events: {
    on(engine: Engine, name: 'collisionStart' | 'collisionActive' | 'collisionEnd', callback: (e: IEventCollision) => void): void;
    on(engine: Engine, name: 'beforeUpdate' | 'afterUpdate', callback: () => void): void;
  };

  const Matter: {
    Engine: typeof Engine;
    Bodies: typeof Bodies;
    Body: typeof Body;
    Composite: typeof Composite;
    Constraint: typeof Constraint;
    Events: typeof Events;
  };
  export default Matter;
}
