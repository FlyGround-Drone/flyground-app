// SPDX-License-Identifier: LicenseRef-FlyGround-Noncommercial-1.0
#include <cstdio>
extern "C" {
int fg_init(), fg_armed(), fg_set_param(unsigned, float), fg_apply_config();
unsigned fg_flags(), fg_modes(), fg_clock_us();
int fg_rates(unsigned,float,float,float), fg_lift(unsigned,float);
float fg_rate_setting(unsigned);
void fg_flight(int,float);
float fg_motor(unsigned), fg_attitude(unsigned), fg_get_param(unsigned);
void fg_step(float,float,float,float,float,float,float,float,float,float,float,int,int,int);
}
int main(int argc, char **argv) {
    if (!fg_init()) return 2;
    if (argc >= 2) {
        FILE *config = std::fopen(argv[1], "r"); if (!config) return 3;
        unsigned index; float value;
        while (std::fscanf(config, "%u %f", &index, &value) == 2) {
            if (!fg_set_param(index, value) || fg_get_param(index) != value) { std::fclose(config); return 4; }
        }
        std::fclose(config); if (!fg_apply_config()) return 5;
    }
    const unsigned curve = argc == 3 ? (argv[2][0] == '1' ? 1 : 2) : 0;
    if (curve) {
        if (!fg_rates(curve, 150, 140, 110) || fg_rate_setting(0) != curve) return 6;
        for (unsigned i = 0; i <= 50; i++) if (!fg_lift(i, (i*i + 10*i)/3000.f)) return 7;
    }
    bool flying = false;
    float gx,gy,gz,qw,qx,qy,qz,roll,pitch,yaw,throttle; int arm,mode,valid;
    while (std::scanf("%f %f %f %f %f %f %f %f %f %f %f %d %d %d", &gx,&gy,&gz,&qw,&qx,&qy,&qz,&roll,&pitch,&yaw,&throttle,&arm,&mode,&valid) == 14) {
        flying = arm && valid && (flying || throttle > 0.1f);
        if (curve) fg_flight(flying, 0.055f);
        fg_step(gx,gy,gz,qw,qx,qy,qz,roll,pitch,yaw,throttle,arm,mode,valid);
        std::printf("FG %d %u %.8f %.8f %.8f %.8f %.6f %.6f %.6f %u %u\n",fg_armed(),fg_flags(),fg_motor(0),fg_motor(1),fg_motor(2),fg_motor(3),fg_attitude(0),fg_attitude(1),fg_attitude(2),fg_modes(),fg_clock_us());
    }
}
