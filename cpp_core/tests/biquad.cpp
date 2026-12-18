#include "filters/biquad.hpp"
int main() {
    eie::Biquad filter({1, 0, 0, 2, -1, 0});
    return filter.process(1) == 0.5 && filter.process(0) == 0.25 ? 0 : 1;
}
