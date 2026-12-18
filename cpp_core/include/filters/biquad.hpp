#pragma once
#include <array>
#include <stdexcept>
namespace eie {
// Direct form II transposed. One instance holds one channel's state.
class Biquad {
    std::array<double, 6> sos;
    double z1 = 0, z2 = 0;
public:
    explicit Biquad(std::array<double, 6> coefficients) : sos(coefficients) {
        if (sos[3] == 0) throw std::invalid_argument("a0 must be nonzero");
        const double a0 = sos[3];
        for (double& value : sos) value /= a0;
    }
    double process(double x) {
        const double y = sos[0] * x + z1;
        z1 = sos[1] * x - sos[4] * y + z2;
        z2 = sos[2] * x - sos[5] * y;
        return y;
    }
};
}
