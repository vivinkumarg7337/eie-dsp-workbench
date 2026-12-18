#include "filters/biquad.hpp"
#include <pybind11/numpy.h>
#include <pybind11/pybind11.h>
#include <pybind11/stl.h>
#include <cmath>
#include <vector>
namespace py = pybind11;

enum class Op { Filter, Gain, Offset, Rectify };
struct Stage { Op op; double value; };

class Pipeline {
    std::vector<Stage> stages;
    std::vector<std::array<double, 6>> coefficients;
    std::vector<eie::Biquad> sections;
public:
    Pipeline(std::vector<std::pair<std::string, double>> blocks,
             std::vector<std::array<double, 6>> sos) : coefficients(std::move(sos)) {
        for (const auto& [kind, value] : blocks) {
            if (kind == "filter") stages.push_back({Op::Filter, value});
            else if (kind == "gain") stages.push_back({Op::Gain, value});
            else if (kind == "offset") stages.push_back({Op::Offset, value});
            else if (kind == "rectify") stages.push_back({Op::Rectify, value});
            else throw std::invalid_argument("Unknown pipeline stage");
        }
        reset();
    }
    void reset() {
        sections.clear();
        for (auto row : coefficients) sections.emplace_back(row);
    }
    py::array_t<double> process(py::array_t<double, py::array::c_style | py::array::forcecast> input) {
        auto x = input.unchecked<1>();
        py::array_t<double> output(x.size());
        auto y = output.mutable_unchecked<1>();
        py::gil_scoped_release release;
        for (py::ssize_t i = 0; i < x.size(); ++i) {
            double v = x(i);
            for (auto stage : stages) {
                switch (stage.op) {
                case Op::Gain: v *= stage.value; break;
                case Op::Offset: v += stage.value; break;
                case Op::Rectify: v = std::abs(v); break;
                case Op::Filter: for (auto& section : sections) v = section.process(v); break;
                }
            }
            y(i) = v;
        }
        return output;
    }
};
PYBIND11_MODULE(eie_native, m) {
    m.attr("version") = "1.0";
    py::class_<Pipeline>(m, "Pipeline")
        .def(py::init<std::vector<std::pair<std::string,double>>,std::vector<std::array<double,6>>>())
        .def("process", &Pipeline::process).def("reset", &Pipeline::reset);
}
